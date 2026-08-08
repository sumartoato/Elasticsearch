require('dotenv').config();
const express = require('express');
const cors = require('cors');
const morgan = require('morgan');

const { checkConnection } = require('./src/config/elasticsearch');
const { ensureIndexExists } = require('./src/services/productService');
const productRoutes = require('./src/routes/productRoutes');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(morgan('dev'));

// Health check: mengecek status aplikasi + cluster Elasticsearch,
// berguna untuk load balancer / orchestrator (mis. Docker/K8s healthcheck).
app.get('/health', async (req, res) => {
  const connected = await checkConnection();
  res.status(connected ? 200 : 503).json({
    status: connected ? 'ok' : 'error',
    elasticsearch: connected ? 'connected' : 'disconnected',
  });
});

app.use('/api/products', productRoutes);

// 404 handler
app.use((req, res) => {
  res.status(404).json({ error: 'Route tidak ditemukan.' });
});

// Error handler global -- semua error yang dilempar via next(err) di
// controller akan berakhir di sini, supaya format error response konsisten.
app.use((err, req, res, next) => {
  console.error(err);
  const statusCode = err.meta?.statusCode || 500;
  res.status(statusCode).json({
    error: err.message || 'Terjadi kesalahan pada server.',
  });
});

async function start() {
  const connected = await checkConnection();
  if (!connected) {
    console.warn(
      '[Peringatan] Server tetap dijalankan walau Elasticsearch belum terhubung. ' +
        'Endpoint yang butuh Elasticsearch akan gagal sampai koneksi berhasil.'
    );
  } else {
    await ensureIndexExists();
  }

  app.listen(PORT, () => {
    console.log(`Server berjalan di http://localhost:${PORT}`);
  });
}

start();

module.exports = app;
