/**
 * Skrip untuk mengisi index dengan data contoh (dummy).
 * Jalankan dengan: npm run seed
 */
require('dotenv').config();
const { checkConnection } = require('../config/elasticsearch');
const { ensureIndexExists, bulkInsertProducts } = require('../services/productService');

const sampleProducts = [
  { name: 'Laptop Gaming ROG Strix', description: 'Laptop gaming dengan performa tinggi untuk main game berat.', category: 'Elektronik', tags: ['laptop', 'gaming'], price: 18500000, stock: 12 },
  { name: 'Laptop Ultrabook Air', description: 'Laptop tipis dan ringan untuk produktivitas sehari-hari.', category: 'Elektronik', tags: ['laptop', 'ultrabook'], price: 12500000, stock: 20 },
  { name: 'Mouse Wireless Ergonomis', description: 'Mouse nirkabel dengan desain ergonomis anti pegal.', category: 'Aksesoris', tags: ['mouse', 'wireless'], price: 250000, stock: 100 },
  { name: 'Keyboard Mekanikal RGB', description: 'Keyboard mekanikal dengan lampu RGB dan switch blue.', category: 'Aksesoris', tags: ['keyboard', 'mekanikal'], price: 750000, stock: 45 },
  { name: 'Kemeja Flanel Pria', description: 'Kemeja flanel motif kotak-kotak, bahan adem.', category: 'Fashion', tags: ['kemeja', 'pria'], price: 150000, stock: 60 },
  { name: 'Sepatu Sneakers Putih', description: 'Sepatu sneakers casual warna putih, cocok untuk sehari-hari.', category: 'Fashion', tags: ['sepatu', 'sneakers'], price: 350000, stock: 30 },
  { name: 'Blender Multifungsi', description: 'Blender untuk membuat jus, smoothie, dan bumbu masakan.', category: 'Rumah Tangga', tags: ['dapur', 'blender'], price: 320000, stock: 25 },
  { name: 'Rice Cooker Digital', description: 'Rice cooker dengan panel digital dan berbagai mode masak.', category: 'Rumah Tangga', tags: ['dapur', 'rice-cooker'], price: 480000, stock: 18 },
  { name: 'Smartphone Kamera 108MP', description: 'Smartphone dengan kamera utama 108MP dan baterai besar.', category: 'Elektronik', tags: ['hp', 'smartphone'], price: 4200000, stock: 40 },
  { name: 'Powerbank 20000mAh', description: 'Powerbank kapasitas besar dengan fast charging.', category: 'Aksesoris', tags: ['powerbank', 'charging'], price: 275000, stock: 80 },
];

async function main() {
  const connected = await checkConnection();
  if (!connected) {
    console.error('Tidak bisa terhubung ke Elasticsearch. Pastikan service berjalan (docker-compose up -d).');
    process.exit(1);
  }

  await ensureIndexExists();
  const result = await bulkInsertProducts(sampleProducts);

  console.log(`Berhasil menambahkan ${result.indexed} produk contoh.`);
  if (result.errors.length > 0) {
    console.error('Beberapa dokumen gagal diindeks:', result.errors);
  }
  process.exit(0);
}

main().catch((err) => {
  console.error('Seed gagal:', err);
  process.exit(1);
});
