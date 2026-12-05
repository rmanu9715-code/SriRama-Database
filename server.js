
const express = require("express");
const path = require("path");
const db = require("./database");

const app = express();
const PORT = 3000;

app.use(express.json());

// Open the existing HTML application
app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "SriRama.html"));
});

// Check server and database
app.get("/api/health", (req, res) => {
  res.json({
    success: true,
    message: "Sri Rama server and SQLite database are running"
  });
});

// Get all customers with rental, return and payment details
app.get("/api/customers", (req, res) => {
  try {
    const customers = db.prepare(`
      SELECT * FROM customers ORDER BY id DESC
    `).all();

    const result = customers.map(customer => {
      const rentals = db.prepare(`
        SELECT * FROM rentals
        WHERE customer_id = ?
        ORDER BY id DESC
      `).all(customer.id);

      const sizes = [];
      const returns = [];
      const payments = [];

      let given = 0;
      let returned = 0;
      let rent = 0;
      let paid = 0;
      let issued = "";

      rentals.forEach(rental => {
        const poles = db.prepare(`
          SELECT pole_size AS feet, quantity AS qty
          FROM rental_poles
          WHERE rental_id = ?
        `).all(rental.id);

        const rentalReturns = db.prepare(`
          SELECT returned_quantity AS qty, return_date AS date
          FROM returns
          WHERE rental_id = ?
        `).all(rental.id);

        const rentalPayments = db.prepare(`
          SELECT amount, payment_method AS method,
                 payment_date AS date, payment_type AS kind
          FROM payments
          WHERE rental_id = ?
        `).all(rental.id);

        sizes.push(...poles);
        returns.push(...rentalReturns);
        payments.push(...rentalPayments);

        given += poles.reduce((sum, p) => sum + p.qty, 0);
        returned += rentalReturns.reduce(
          (sum, r) => sum + r.qty, 0
        );

        rent += Number(rental.total_rent || 0);

        paid += rentalPayments.reduce(
          (sum, p) => sum + Number(p.amount), 0
        );

        if (!issued || rental.issued_date < issued) {
          issued = rental.issued_date;
        }
      });

      return {
        id: String(customer.id),
        name: customer.name,
        phone: customer.phone || "",
        note: customer.notes || "",
        sizes,
        given,
        returned,
        rent,
        paid,
        issued,
        returns,
        payments
      };
    });

    res.json({
      success: true,
      customers: result
    });

  } catch (error) {
    console.error("Customer fetch error:", error);
    res.status(500).json({
      success: false,
      message: "Unable to fetch customers"
    });
  }
});

// Add a new customer and rental
app.post("/api/customers", (req, res) => {
  try {
    const {
      name,
      phone,
      sizes,
      rent,
      advance,
      method,
      issued,
      note
    } = req.body;

    if (!name || !name.trim()) {
      return res.status(400).json({
        success: false,
        message: "Customer name is required"
      });
    }

    if (!Array.isArray(sizes) || sizes.length === 0) {
      return res.status(400).json({
        success: false,
        message: "At least one pole size is required"
      });
    }

    for (const pole of sizes) {
      if (
        !Number.isFinite(Number(pole.feet)) ||
        Number(pole.feet) < 6 ||
        Number(pole.feet) > 18 ||
        !Number.isInteger(Number(pole.qty)) ||
        Number(pole.qty) < 1
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid pole size or quantity"
        });
      }
    }

    const totalRent = Number(rent) || 0;
    const advanceAmount = Number(advance) || 0;

    if (
      !Number.isFinite(totalRent) ||
      !Number.isFinite(advanceAmount) ||
      totalRent < 0 ||
      advanceAmount < 0
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid rent or advance amount"
      });
    }

    if (advanceAmount > totalRent) {
      return res.status(400).json({
        success: false,
        message: "Advance cannot exceed total rent"
      });
    }

    const createCustomer = db.transaction(() => {
      const customerResult = db.prepare(`
        INSERT INTO customers (name, phone, notes)
        VALUES (?, ?, ?)
      `).run(name.trim(), phone || "", note || "");

      const customerId = Number(customerResult.lastInsertRowid);

      const rentalResult = db.prepare(`
        INSERT INTO rentals (customer_id, issued_date, total_rent)
        VALUES (?, ?, ?)
      `).run(customerId, issued, totalRent);

      const rentalId = Number(rentalResult.lastInsertRowid);

      const insertPole = db.prepare(`
        INSERT INTO rental_poles (rental_id, pole_size, quantity)
        VALUES (?, ?, ?)
      `);

      sizes.forEach(pole => {
        insertPole.run(rentalId, Number(pole.feet), Number(pole.qty));
      });

      if (advanceAmount > 0) {
        db.prepare(`
          INSERT INTO payments
          (rental_id, amount, payment_method, payment_type, payment_date)
          VALUES (?, ?, ?, ?, ?)
        `).run(
          rentalId,
          advanceAmount,
          method || "Cash",
          "Advance",
          issued
        );
      }

      return customerId;
    });

    const customerId = createCustomer();

    res.status(201).json({
      success: true,
      message: "Customer registered successfully",
      customerId
    });

  } catch (error) {
    console.error("Customer registration error:", error);
    res.status(500).json({
      success: false,
      message: "Unable to register customer"
    });
  }
});

// Record returned poles
app.post("/api/returns", (req, res) => {
  try {
    const { customerId, qty, date } = req.body;

    const quantity = Number(qty);
    const customer = db.prepare(`
      SELECT id FROM customers WHERE id = ?
    `).get(customerId);

    if (!customer || !Number.isInteger(quantity) || quantity < 1 || !date) {
      return res.status(400).json({
        success: false,
        message: "Invalid customer, quantity or date"
      });
    }

    const rental = db.prepare(`
      SELECT id FROM rentals
      WHERE customer_id = ?
      ORDER BY id DESC LIMIT 1
    `).get(customerId);

    if (!rental) {
      return res.status(404).json({
        success: false,
        message: "Rental record not found"
      });
    }

    const given = db.prepare(`
      SELECT COALESCE(SUM(quantity), 0) AS total
      FROM rental_poles WHERE rental_id = ?
    `).get(rental.id).total;

    const returned = db.prepare(`
      SELECT COALESCE(SUM(returned_quantity), 0) AS total
      FROM returns WHERE rental_id = ?
    `).get(rental.id).total;

    if (quantity > given - returned) {
      return res.status(400).json({
        success: false,
        message: "Return quantity exceeds remaining poles"
      });
    }

    db.prepare(`
      INSERT INTO returns (rental_id, returned_quantity, return_date)
      VALUES (?, ?, ?)
    `).run(rental.id, quantity, date);

    res.status(201).json({
      success: true,
      message: "Pole return recorded successfully"
    });

  } catch (error) {
    console.error("Return error:", error);
    res.status(500).json({
      success: false,
      message: "Unable to record return"
    });
  }
});

// Record customer payment
app.post("/api/payments", (req, res) => {
  try {
    const { customerId, amount, method, date } = req.body;

    const paymentAmount = Number(amount);

    if (
      !Number.isFinite(paymentAmount) ||
      paymentAmount <= 0 ||
      !date
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid payment amount or date"
      });
    }

    const customer = db.prepare(`
      SELECT id FROM customers WHERE id = ?
    `).get(customerId);

    if (!customer) {
      return res.status(404).json({
        success: false,
        message: "Customer not found"
      });
    }

    const rental = db.prepare(`
      SELECT id FROM rentals
      WHERE customer_id = ?
      ORDER BY id DESC LIMIT 1
    `).get(customerId);

    if (!rental) {
      return res.status(404).json({
        success: false,
        message: "Rental not found"
      });
    }

    db.prepare(`
      INSERT INTO payments
      (rental_id, amount, payment_method, payment_type, payment_date)
      VALUES (?, ?, ?, ?, ?)
    `).run(
      rental.id,
      paymentAmount,
      method || "Cash",
      "Payment",
      date
    );

    res.status(201).json({
      success: true,
      message: "Payment recorded successfully"
    });

  } catch (error) {
    console.error("Payment error:", error);
    res.status(500).json({
      success: false,
      message: "Unable to record payment"
    });
  }
});

// Delete a customer and associated records
app.delete("/api/customers/:id", (req, res) => {
  try {
    const result = db.prepare(`
      DELETE FROM customers WHERE id = ?
    `).run(req.params.id);

    if (result.changes === 0) {
      return res.status(404).json({
        success: false,
        message: "Customer not found"
      });
    }

    res.json({
      success: true,
      message: "Customer deleted successfully"
    });

  } catch (error) {
    console.error("Delete error:", error);
    res.status(500).json({
      success: false,
      message: "Unable to delete customer"
    });
  }
});

// Start server
app.listen(PORT, () => {
  console.log("-----------------------------------");
  console.log("Sri Rama Pole Rental Shop");
  console.log("Server running at http://localhost:" + PORT);
  console.log("SQLite database connected");
  console.log("-----------------------------------");
});
