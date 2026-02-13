import express from "express";
import mysql from "mysql2";
import cors from "cors";
import multer from "multer";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const app = express();

// Middleware
app.use(cors());
app.use(express.json());
app.use("/uploads", express.static(path.join(__dirname, "uploads")));

// Database Connection
const db = mysql.createConnection({
  host: "localhost",
  user: "root",
  password: "",
  database: "sdb_rent",
  port: 3307,
});

db.connect((err) => {
  if (err) {
    console.error("❌ Database Connection Failed:", err.message);
    process.exit(1);
  }
  console.log("✅ Connected to Database: sdb_rent");
});

// Upload Directory Setup
const uploadDir = path.join(__dirname, "uploads");
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir);

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, "uploads/"),
  filename: (req, file, cb) => {
    const uniqueName = "DOC-" + Date.now() + path.extname(file.originalname);
    cb(null, uniqueName);
  },
});
const upload = multer({ storage: storage });

// ============================================
// HEALTH CHECK
// ============================================
app.get("/api/health", (req, res) => {
  res.json({
    status: "OK",
    message: "Backend RentHeavyPro Running",
    timestamp: new Date().toISOString(),
    database: "Connected",
  });
});

// ============================================
// PRODUCTS ENDPOINTS
// ============================================

// GET ALL PRODUCTS
app.get("/api/products", (req, res) => {
  const sql = "SELECT * FROM products ORDER BY id ASC";
  db.query(sql, (err, results) => {
    if (err) {
      console.error("❌ Error fetching products:", err);
      return res.status(500).json({
        success: false,
        error: "Database error",
        message: err.message,
      });
    }
    res.json(results);
  });
});

// GET SINGLE PRODUCT
app.get("/api/products/:id", (req, res) => {
  const { id } = req.params;
  const sql = "SELECT * FROM products WHERE id = ?";
  db.query(sql, [id], (err, results) => {
    if (err) {
      console.error("❌ Error fetching product:", err);
      return res.status(500).json({ success: false, error: err.message });
    }
    if (results.length === 0) {
      return res
        .status(404)
        .json({ success: false, message: "Product not found" });
    }
    res.json({ success: true, data: results[0] });
  });
});

// ADD NEW PRODUCT
app.post("/api/products", upload.single("image_product"), (req, res) => {
  const { name, category, price, description, stock, status } = req.body;
  const imageUrl = req.file ? req.file.filename : null;

  if (!name || !category || !price || !stock || !status) {
    return res.status(400).json({
      success: false,
      message: "Semua field wajib diisi.",
    });
  }

  const sql = `INSERT INTO products (name, category, price, image, description, stock, status) 
               VALUES (?, ?, ?, ?, ?, ?, ?)`;

  db.query(
    sql,
    [name, category, price, imageUrl, description, stock, status],
    (err, result) => {
      if (err) {
        console.error("❌ Error adding product:", err);
        return res.status(500).json({
          success: false,
          message: "Gagal menambahkan produk ke database.",
        });
      }
      res.status(201).json({
        success: true,
        message: "Produk berhasil ditambahkan",
        id: result.insertId,
      });
    },
  );
});

// UPDATE PRODUCT
app.put("/api/products/:id", upload.single("image_product"), (req, res) => {
  const { id } = req.params;
  const { name, category, price, description, stock, status, current_image } =
    req.body;

  const newImageName = req.file ? req.file.filename : current_image;

  if (!name || !category || !price || !stock || !status) {
    return res.status(400).json({
      success: false,
      message: "Semua field wajib diisi.",
    });
  }

  const sql = `UPDATE products 
               SET name = ?, category = ?, price = ?, image = ?, description = ?, stock = ?, status = ? 
               WHERE id = ?`;

  db.query(
    sql,
    [name, category, price, newImageName, description, stock, status, id],
    (err, result) => {
      if (err) {
        console.error("❌ Error updating product:", err);
        return res.status(500).json({
          success: false,
          message: "Gagal mengupdate produk.",
        });
      }
      if (result.affectedRows === 0) {
        return res.status(404).json({
          success: false,
          message: "Produk tidak ditemukan.",
        });
      }

      // Hapus file lama jika ada upload baru
      if (req.file && current_image && current_image !== newImageName) {
        const oldPath = path.join(__dirname, "uploads", current_image);
        fs.unlink(oldPath, (err) => {
          if (err) console.error("Gagal menghapus file lama:", err);
        });
      }

      res.json({ success: true, message: "Produk berhasil diupdate." });
    },
  );
});

// DELETE PRODUCT
app.delete("/api/products/:id", (req, res) => {
  const { id } = req.params;

  // Ambil info produk dulu untuk hapus gambarnya
  const selectSql = "SELECT image FROM products WHERE id = ?";
  db.query(selectSql, [id], (err, results) => {
    if (err) {
      console.error("❌ Error fetching product:", err);
      return res.status(500).json({
        success: false,
        message: "Gagal mengambil data produk.",
      });
    }

    if (results.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Produk tidak ditemukan.",
      });
    }

    const imageName = results[0].image;

    // Hapus dari database
    const deleteSql = "DELETE FROM products WHERE id = ?";
    db.query(deleteSql, [id], (err, result) => {
      if (err) {
        console.error("❌ Error deleting product:", err);
        return res.status(500).json({
          success: false,
          message: "Gagal menghapus produk.",
        });
      }

      // Hapus file gambar jika ada
      if (imageName && imageName.length > 5) {
        const imagePath = path.join(__dirname, "uploads", imageName);
        fs.unlink(imagePath, (err) => {
          if (err) console.error("Gagal menghapus file gambar:", err);
        });
      }

      res.json({
        success: true,
        message: "Produk berhasil dihapus.",
      });
    });
  });
});

// ============================================
// CHECKOUT & TRANSACTIONS
// ============================================
app.post("/api/checkout", upload.single("sim_document"), (req, res) => {
  const {
    customer_name,
    project_loc,
    product_id,
    total_rental_fee,
    start_date,
    duration,
    user_id,
  } = req.body;

  const ktp_sim_image = req.file ? req.file.filename : null;

  if (!ktp_sim_image) {
    return res.status(400).json({
      success: false,
      message: "Dokumen Legalitas Wajib Diupload!",
    });
  }

  const orderId = "TRX-" + Date.now();
  const status = "PAID_VERIFY";
  const cleanedTotalFee = String(total_rental_fee).replace(/[^0-9.]/g, "");

  const sql = `INSERT INTO transactions 
    (order_id, customer_name, project_loc, product_id, total_rental_fee, start_date, duration, ktp_sim_image, status, user_id) 
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;

  db.query(
    sql,
    [
      orderId,
      customer_name,
      project_loc,
      product_id,
      cleanedTotalFee,
      start_date,
      duration,
      ktp_sim_image,
      status,
      user_id,
    ],
    (err, result) => {
      if (err) {
        console.error("❌ Error inserting transaction:", err);
        return res.status(500).json({
          success: false,
          error: "Failed to save order",
          message: err.message,
        });
      }
      res.json({
        success: true,
        orderId,
        message: "Order berhasil, menunggu verifikasi admin.",
      });
    },
  );
});

// ============================================
// ORDERS (Admin & User)
// ============================================
app.get("/api/orders", (req, res) => {
  const sql = `SELECT t.*, p.name as item_name, p.image as item_image, 
               t.customer_name, t.ktp_sim_image as document_path 
               FROM transactions t 
               LEFT JOIN products p ON t.product_id = p.id 
               ORDER BY t.created_at DESC`;

  db.query(sql, (err, results) => {
    if (err) {
      console.error("❌ Error fetching orders:", err);
      return res.status(500).json({ success: false, error: err.message });
    }
    res.json(results);
  });
});

app.get("/api/my-orders/:userId", (req, res) => {
  const { userId } = req.params;
  const sql = `SELECT t.*, p.name as item_name, p.price as item_price, p.image as item_image 
               FROM transactions t 
               LEFT JOIN products p ON t.product_id = p.id 
               WHERE t.user_id = ? 
               ORDER BY t.created_at DESC`;

  db.query(sql, [userId], (err, results) => {
    if (err) {
      console.error("❌ Error fetching user orders:", err);
      return res.status(500).json({
        success: false,
        message: "Error fetching user orders",
      });
    }
    res.json(results);
  });
});

// ============================================
// RENTAL EXTENSION
// ============================================
app.post("/api/extend-rental", (req, res) => {
  const { orderId, additionalDuration, additionalFee } = req.body;

  if (!orderId || !additionalDuration || additionalFee === undefined) {
    return res.status(400).json({
      success: false,
      message: "Data perpanjangan tidak lengkap",
    });
  }

  const checkSql =
    "SELECT total_rental_fee FROM transactions WHERE order_id = ?";
  db.query(checkSql, [orderId], (err, results) => {
    if (err || results.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Order tidak ditemukan",
      });
    }

    const existingOrder = results[0];
    const currentTotalFee = parseFloat(existingOrder.total_rental_fee) || 0;
    const newTotalFee = currentTotalFee + parseFloat(additionalFee);

    const updateSql = `UPDATE transactions 
                       SET duration = CONCAT(duration, ' + ', ?), 
                           total_rental_fee = ?, 
                           status = 'EXTENDED' 
                       WHERE order_id = ?`;

    db.query(
      updateSql,
      [additionalDuration, newTotalFee, orderId],
      (err, result) => {
        if (err) {
          console.error("❌ Update error:", err);
          return res.status(500).json({
            success: false,
            message: "Gagal memproses perpanjangan",
          });
        }

        res.json({
          success: true,
          message: "Perpanjangan sewa berhasil diajukan!",
        });
      },
    );
  });
});

// ============================================
// ADMIN - UPDATE ORDER STATUS
// ============================================
app.post("/api/admin/update-order-status", (req, res) => {
  const { orderId, status } = req.body;

  if (!orderId || !status) {
    return res.status(400).json({
      success: false,
      message: "Order ID dan Status wajib diisi.",
    });
  }

  const sql = "UPDATE transactions SET status = ? WHERE order_id = ?";

  db.query(sql, [status, orderId], (err, result) => {
    if (err) {
      console.error("❌ Admin Update Error:", err);
      return res.status(500).json({
        success: false,
        message: "Gagal mengupdate status.",
      });
    }
    if (result.affectedRows === 0) {
      return res.status(404).json({
        success: false,
        message: "Order tidak ditemukan.",
      });
    }

    res.json({
      success: true,
      message: `Status order ${orderId} berhasil diubah menjadi ${status}.`,
    });
  });
});

// ============================================
// INVOICE
// ============================================
app.get("/api/invoice/:orderId", (req, res) => {
  const { orderId } = req.params;

  const sql = `SELECT t.*, p.name as item_name, p.price as item_price, p.image as item_image 
               FROM transactions t 
               LEFT JOIN products p ON t.product_id = p.id 
               WHERE t.order_id = ?`;

  db.query(sql, [orderId], (err, results) => {
    if (err) {
      return res.status(500).json({
        success: false,
        message: "Database error",
      });
    }

    if (results.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Invoice tidak ditemukan",
      });
    }

    res.json({ success: true, data: results[0] });
  });
});

// ============================================
// LOGIN
// ============================================
app.post("/api/login", (req, res) => {
  const { username, password } = req.body;

  const sql = "SELECT * FROM users WHERE username = ? AND password = ?";
  db.query(sql, [username, password], (err, result) => {
    if (err) {
      console.error("❌ Login error:", err);
      return res.status(500).json({ message: "Database Error" });
    }

    if (result.length > 0) {
      res.json({
        success: true,
        message: "Login Berhasil",
        data: result[0],
      });
    } else {
      res.status(401).json({
        success: false,
        message: "Username/Password Salah",
      });
    }
  });
});

// ============================================
// START SERVER
// ============================================
const PORT = 5000;
app.listen(PORT, () => {
  console.log("\n" + "=".repeat(50));
  console.log("🚀 Backend RentHeavyPro Started Successfully!");
  console.log("=".repeat(50));
  console.log(`📍 Server Running: http://localhost:${PORT}`);
  console.log(`🔗 API Base URL: http://localhost:${PORT}/api`);
  console.log(`💚 Health Check: http://localhost:${PORT}/api/health`);
  console.log(`📦 Products: http://localhost:${PORT}/api/products`);
  console.log("=".repeat(50) + "\n");
});
