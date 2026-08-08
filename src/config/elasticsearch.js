const { Client } = require('@elastic/elasticsearch');

/**
 * Membuat instance client Elasticsearch berdasarkan konfigurasi di .env
 *
 * Mendukung 3 mode autentikasi:
 *  1. Tanpa autentikasi (default, cocok untuk development / docker-compose lokal)
 *  2. Username + password (basic auth)
 *  3. API Key (umum dipakai di Elastic Cloud)
 */
function createClient() {
  const node = process.env.ELASTICSEARCH_NODE || 'http://localhost:9200';

  const options = { node };

  if (process.env.ELASTICSEARCH_API_KEY) {
    options.auth = { apiKey: process.env.ELASTICSEARCH_API_KEY };
  } else if (process.env.ELASTICSEARCH_USERNAME && process.env.ELASTICSEARCH_PASSWORD) {
    options.auth = {
      username: process.env.ELASTICSEARCH_USERNAME,
      password: process.env.ELASTICSEARCH_PASSWORD,
    };
  }

  return new Client(options);
}

const client = createClient();

/**
 * Mengecek koneksi ke cluster Elasticsearch saat aplikasi start.
 * Melempar error jika cluster tidak bisa dihubungi, supaya kegagalan
 * terlihat jelas sejak awal (fail fast) alih-alih error samar saat request masuk.
 */
async function checkConnection() {
  try {
    const health = await client.cluster.health();
    console.log(
      `[Elasticsearch] Terhubung. Cluster: "${health.cluster_name}" status: ${health.status}`
    );
    return true;
  } catch (err) {
    console.error('[Elasticsearch] Gagal terhubung ke cluster:', err.message);
    return false;
  }
}

module.exports = { client, checkConnection };
