# Elasticsearch + Node.js — Product Search API

Aplikasi contoh **CRUD & Full-Text Search Engine** untuk data produk, dibangun dengan **Node.js (Express)** sebagai REST API dan **Elasticsearch** sebagai mesin pencari/database utamanya. Proyek ini dibuat untuk belajar sekaligus jadi starter-kit yang siap dikembangkan.

Fitur yang tersedia:

- ✅ CRUD produk (Create, Read, Update, Delete)
- 🔎 Full-text search dengan relevansi (scoring), boosting, dan toleransi typo (fuzzy)
- 🧮 Filter by kategori & rentang harga + Facet/Aggregation (mirip filter di e-commerce)
- ⌨️ Autocomplete / suggestion saat mengetik
- 📦 Bulk insert (import banyak data sekaligus)
- 🩺 Health check koneksi ke cluster Elasticsearch
- 🐳 `docker-compose` siap pakai untuk Elasticsearch + Kibana

---

## 1. Arsitektur & Alur Kerja

```
Client (curl / Postman / Frontend)
        │  HTTP Request (JSON)
        ▼
 Express Router  (src/routes/productRoutes.js)
        │
        ▼
 Controller      (src/controllers/productController.js)
   - Validasi input
   - Terjemahkan HTTP request -> pemanggilan service
        │
        ▼
 Service Layer   (src/services/productService.js)
   - Menyusun Query DSL Elasticsearch (bool, match, range, aggs, dst)
   - Memanggil @elastic/elasticsearch client
        │
        ▼
 Elasticsearch Client (src/config/elasticsearch.js)
        │  HTTP (JSON) ke REST API Elasticsearch
        ▼
 Elasticsearch Cluster (Docker container, port 9200)
   - Menyimpan dokumen dalam index "products"
   - Melakukan indexing (analisis teks) & pencarian (scoring)
```

Pola yang dipakai adalah **layered architecture** sederhana: `route -> controller -> service -> elasticsearch client`. Tujuannya supaya logika query Elasticsearch terpusat di satu layer (`service`) dan mudah diuji/diganti tanpa mengubah controller.

```
.
├── server.js                     # Entry point: setup Express, middleware, start server
├── docker-compose.yml            # Menjalankan Elasticsearch + Kibana secara lokal
├── .env.example                  # Contoh konfigurasi environment variable
└── src/
    ├── config/
    │   ├── elasticsearch.js      # Membuat & mengecek koneksi client Elasticsearch
    │   └── indexMapping.js       # Definisi mapping & settings index "products"
    ├── services/
    │   └── productService.js     # Semua query DSL & operasi ke Elasticsearch
    ├── controllers/
    │   └── productController.js  # Validasi request & format response HTTP
    ├── routes/
    │   └── productRoutes.js      # Definisi endpoint REST API
    └── seed/
        └── seedData.js           # Skrip mengisi data contoh (dummy)
```

---

## 2. Konsep Dasar Elasticsearch (dan bagaimana dipakai di aplikasi ini)

Bagian ini menjelaskan **cara kerja Elasticsearch secara detail**, dikaitkan langsung dengan kode di repo ini.

### 2.1 Apa itu Elasticsearch?

Elasticsearch adalah **mesin pencari & analitik terdistribusi** yang dibangun di atas [Apache Lucene](https://lucene.apache.org/). Berbeda dari database relasional (yang mencari dengan `WHERE column = value` secara exact match/scan), Elasticsearch dirancang untuk **full-text search**: mencari kata/frasa di dalam teks panjang, mengurutkan hasil berdasarkan relevansi, dan tetap cepat walau datanya jutaan dokumen.

Istilah penting:

| Istilah | Analogi di database relasional | Penjelasan |
|---|---|---|
| **Cluster** | - | Kumpulan satu atau lebih node Elasticsearch yang bekerja sama |
| **Node** | - | Satu instance/proses Elasticsearch (di repo ini: 1 container Docker) |
| **Index** | Tabel | Kumpulan dokumen dengan struktur (mapping) serupa, mis. index `products` |
| **Document** | Baris (row) | Satu unit data dalam format JSON, mis. satu produk |
| **Field** | Kolom | Atribut dalam dokumen, mis. `name`, `price` |
| **Mapping** | Schema/DDL | Definisi tipe data tiap field (`text`, `keyword`, `float`, dst) |
| **Shard** | Partisi tabel | Index dipecah menjadi beberapa shard agar data & beban tersebar |
| **Replica** | Standby/mirror | Salinan shard untuk high-availability & load pembacaan |

### 2.2 Inverted Index — inti dari full-text search

Ketika sebuah dokumen dimasukkan (`index`), Elasticsearch **tidak** menyimpannya seperti baris tabel biasa. Untuk field bertipe `text`, isinya diproses oleh **analyzer**, yaitu:

1. **Character filter** — membersihkan teks mentah (mis. hapus HTML tag).
2. **Tokenizer** — memecah teks jadi kata-kata ("token"). Mis. `"Laptop Gaming ROG Strix"` → `["laptop", "gaming", "rog", "strix"]`.
3. **Token filter** — normalisasi token, mis. `lowercase`, hapus stopword, stemming.

Hasilnya disusun menjadi **inverted index**: struktur seperti index buku, memetakan **kata → daftar dokumen yang mengandung kata itu**.

```
Token       -> Daftar Dokumen (posting list)
"laptop"    -> [doc_1, doc_2]
"gaming"    -> [doc_1]
"ultrabook" -> [doc_2]
```

Inilah kenapa pencarian teks di Elasticsearch jauh lebih cepat daripada `LIKE '%kata%'` di SQL: Elasticsearch tinggal melihat entri "kata" di index tersebut, bukan mengecek satu-satu tiap baris.

Field bertipe `keyword` (seperti `category` di aplikasi ini) **tidak** dianalisis/ditokenisasi — nilainya disimpan utuh (exact value), cocok untuk filter, sorting, dan aggregation, bukan pencarian kata sebagian.

### 2.3 Mapping index di aplikasi ini (`src/config/indexMapping.js`)

```js
name: {
  type: 'text',                 // full-text search (dianalisis)
  fields: {
    keyword: { type: 'keyword' },      // exact match / sorting
    autocomplete: { type: 'text', analyzer: 'autocomplete_analyzer' } // untuk prefix search
  }
}
```

Field `name` didefinisikan sebagai **multi-field**: field yang sama disimpan dengan 3 cara berbeda untuk 3 kebutuhan berbeda:

- `name` → dicari via full-text search biasa (`"laptop gaming"` bisa ketemu walau urutan kata beda).
- `name.keyword` → dipakai kalau butuh exact match / sort alfabetis.
- `name.autocomplete` → dianalisis dengan filter **edge_ngram** (`min_gram: 1, max_gram: 20`), yang memecah kata menjadi potongan prefix: `"laptop"` → `l, la, lap, lapt, lapto, laptop`. Inilah yang membuat fitur autocomplete bisa mencocokkan ketikan sebagian kata secara instan.

Field `category` & `tags` → `keyword` (untuk filter & facet). Field `price` & `stock` → numerik (untuk range query & agregasi statistik). Field `createdAt` → `date` (untuk sorting berdasarkan waktu).

### 2.4 Query DSL — bagaimana pencarian disusun (`src/services/productService.js`)

Elasticsearch menerima query dalam bentuk JSON yang disebut **Query DSL**. Endpoint `GET /api/products/search` menyusun query `bool` seperti ini:

```json
{
  "query": {
    "bool": {
      "must": [
        { "multi_match": { "query": "laptop", "fields": ["name^3", "description"], "fuzziness": "AUTO" } }
      ],
      "filter": [
        { "term": { "category": "Elektronik" } },
        { "range": { "price": { "gte": 1000000, "lte": 20000000 } } }
      ]
    }
  },
  "aggs": {
    "by_category": { "terms": { "field": "category" } },
    "price_stats": { "stats": { "field": "price" } }
  }
}
```

Penjelasan bagian-bagiannya:

- **`must` vs `filter`** — keduanya sama-sama "kondisi AND", tapi `must` **mempengaruhi relevance score** (`_score`), sedangkan `filter` **tidak** — hanya include/exclude dokumen. Karena hasil `filter` tidak butuh scoring, Elasticsearch bisa meng-cache-nya sehingga lebih cepat. Prinsipnya: pakai `filter` untuk kondisi pasti (kategori, rentang harga), pakai `must`/`should` untuk kondisi yang perlu ranking relevansi (kata kunci pencarian).
- **`multi_match`** — mencari satu kata kunci di beberapa field sekaligus. `"name^3"` artinya kecocokan pada field `name` diberi bobot (**boost**) 3x lebih penting daripada `description`, karena kecocokan di judul produk biasanya lebih relevan.
- **`fuzziness: "AUTO"`** — memberi toleransi typo memakai [Levenshtein distance](https://en.wikipedia.org/wiki/Levenshtein_distance) (jumlah huruf yang beda). Contoh: mengetik `"laptp"` tetap bisa menemukan `"laptop"`.
- **`term` / `range`** — filter exact match dan filter rentang angka.
- **`aggs` (aggregation)** — dihitung dari seluruh dokumen yang cocok dengan query (bukan hanya yang ditampilkan di halaman ini). `terms` aggregation menghasilkan jumlah produk per kategori (facet), `stats` menghasilkan min/max/avg/sum harga. Ini yang membuat aggregation berbeda dari `GROUP BY` biasa: bisa dihitung **bersamaan** dengan full-text search dalam satu request.

### 2.5 Relevance Scoring (`_score`)

Setiap hasil pencarian full-text diberi skor oleh algoritma **BM25** (default Elasticsearch sejak versi 5+), berdasarkan hal seperti:

- **Term Frequency (TF)** — makin sering kata kunci muncul di dokumen, makin relevan.
- **Inverse Document Frequency (IDF)** — kata yang jarang muncul di seluruh index (mis. "ultrabook") dianggap lebih signifikan daripada kata umum (mis. "dan", "yang").
- **Field length norm** — kecocokan di field pendek (judul) dianggap lebih signifikan daripada di field panjang (deskripsi).

Hasil pencarian pada aplikasi ini otomatis diurutkan dari `_score` tertinggi ke terendah (default Elasticsearch), berbeda dengan endpoint `list` biasa yang diurutkan berdasarkan `createdAt` (lihat kode `listProducts`).

### 2.6 Alur CRUD di balik layar

| Operasi | Method client ES | Cara kerja internal singkat |
|---|---|---|
| Create | `client.index()` | Dokumen ditulis ke **translog** (write-ahead log) lalu ke in-memory buffer; secara berkala di-*refresh* jadi segmen Lucene yang bisa dicari (default tiap 1 detik). Di kode ini dipakai `refresh: 'wait_for'` supaya response API menunggu sampai dokumen benar-benar bisa langsung dicari (cocok untuk demo, sebaiknya dimatikan di production ber-traffic tinggi). |
| Read by id | `client.get()` | Diambil langsung dari shard yang tepat (dihitung dari hash `_id`) — bukan proses "search", jadi sangat cepat (mirip primary key lookup). |
| Update | `client.update()` | Karena segmen Lucene bersifat *immutable* (tidak bisa diedit), ES sebenarnya mengambil dokumen lama, menggabungkan (`merge`) dengan field baru, lalu menulis dokumen baru dan menandai dokumen lama sebagai "deleted" (akan dibersihkan saat proses *merge segment* berjalan). |
| Delete | `client.delete()` | Dokumen ditandai `deleted` (soft delete secara internal), baru benar-benar dibuang dari disk saat segment merge. |
| Bulk insert | `client.bulk()` | Banyak operasi index dikirim dalam **satu** request HTTP (format newline-delimited JSON), sehingga jauh lebih efisien daripada memanggil `index()` berulang kali karena overhead network per-dokumen dihindari. |

### 2.7 Autocomplete

Endpoint `GET /api/products/autocomplete?q=lap` mencari di field `name.autocomplete` menggunakan query `match` biasa. Karena field ini sudah "dipecah" jadi prefix saat indexing (lihat 2.3), pencarian `"lap"` langsung cocok dengan token `"lap"` hasil edge_ngram dari kata `"laptop"`, tanpa perlu wildcard/regex yang jauh lebih lambat.

---

## 3. Prasyarat

- **Node.js** ≥ 18
- **Docker** & **Docker Compose** (untuk menjalankan Elasticsearch secara lokal) — atau akses ke cluster Elasticsearch lain (mis. Elastic Cloud)

---

## 4. Cara Menjalankan

### 4.1 Jalankan Elasticsearch (via Docker)

```bash
docker-compose up -d
```

Tunggu beberapa saat, lalu cek cluster sudah hidup:

```bash
curl http://localhost:9200
```

> Kibana (dashboard visual untuk eksplorasi data) otomatis ikut jalan di `http://localhost:5601`.

### 4.2 Install dependency & konfigurasi

```bash
npm install
cp .env.example .env
```

Sesuaikan isi `.env` jika perlu (default sudah cocok untuk docker-compose di atas).

### 4.3 Isi data contoh (opsional tapi disarankan)

```bash
npm run seed
```

Perintah ini membuat index `products` (dengan mapping custom) dan mengisi 10 data produk contoh.

### 4.4 Jalankan server

```bash
npm start
# atau mode auto-reload saat development:
npm run dev
```

Server berjalan di `http://localhost:3000`. Cek kesehatan koneksi:

```bash
curl http://localhost:3000/health
```

---

## 5. Dokumentasi API

Base URL: `http://localhost:3000/api/products`

### 5.1 Buat produk baru

```
POST /api/products
Content-Type: application/json

{
  "name": "Laptop Gaming ROG Strix",
  "description": "Laptop gaming performa tinggi",
  "category": "Elektronik",
  "tags": ["laptop", "gaming"],
  "price": 18500000,
  "stock": 12
}
```

```bash
curl -X POST http://localhost:3000/api/products \
  -H "Content-Type: application/json" \
  -d '{"name":"Laptop Gaming ROG Strix","category":"Elektronik","price":18500000,"stock":12}'
```

### 5.2 Ambil produk berdasarkan ID

```bash
curl http://localhost:3000/api/products/<id>
```

### 5.3 Update produk (partial update)

```bash
curl -X PUT http://localhost:3000/api/products/<id> \
  -H "Content-Type: application/json" \
  -d '{"price": 17500000, "stock": 8}'
```

### 5.4 Hapus produk

```bash
curl -X DELETE http://localhost:3000/api/products/<id>
```

### 5.5 List semua produk (pagination)

```bash
curl "http://localhost:3000/api/products?page=1&limit=10"
```

### 5.6 Full-text search + filter + facet

```bash
curl "http://localhost:3000/api/products/search?q=laptop&category=Elektronik&minPrice=1000000&maxPrice=20000000&page=1&limit=10"
```

Contoh response:

```json
{
  "data": [
    { "id": "...", "score": 4.82, "name": "Laptop Gaming ROG Strix", "category": "Elektronik", "price": 18500000, "...": "..." }
  ],
  "pagination": { "page": 1, "limit": 10, "total": 2, "totalPages": 1 },
  "facets": {
    "categories": [{ "category": "Elektronik", "count": 2 }],
    "priceStats": { "count": 2, "min": 12500000, "max": 18500000, "avg": 15500000, "sum": 31000000 }
  }
}
```

### 5.7 Autocomplete

```bash
curl "http://localhost:3000/api/products/autocomplete?q=lap"
```

### 5.8 Bulk insert

```bash
curl -X POST http://localhost:3000/api/products/bulk \
  -H "Content-Type: application/json" \
  -d '{"products":[{"name":"Produk A","category":"Umum","price":10000},{"name":"Produk B","category":"Umum","price":20000}]}'
```

---

## 6. Environment Variables (`.env`)

| Variabel | Default | Keterangan |
|---|---|---|
| `ELASTICSEARCH_NODE` | `http://localhost:9200` | Alamat node/cluster Elasticsearch |
| `ELASTICSEARCH_USERNAME` / `ELASTICSEARCH_PASSWORD` | - | Basic auth (opsional, mis. untuk cluster dengan security aktif) |
| `ELASTICSEARCH_API_KEY` | - | API Key auth (opsional, umum dipakai di Elastic Cloud) |
| `ELASTICSEARCH_INDEX` | `products` | Nama index yang dipakai aplikasi |
| `PORT` | `3000` | Port server Express |

---

## 7. Troubleshooting

- **`/health` mengembalikan `disconnected`** → pastikan `docker-compose up -d` sudah jalan dan port `9200` tidak dipakai proses lain (`docker ps`, `curl http://localhost:9200`).
- **`index_not_found_exception`** → jalankan `npm run seed` sekali, atau pastikan `ensureIndexExists()` sempat berjalan (dipanggil otomatis saat `npm start` jika koneksi berhasil).
- **Hasil pencarian tidak muncul langsung setelah insert** → aplikasi ini sudah pakai `refresh: 'wait_for'` di operasi tulis supaya langsung searchable; jika dimatikan (untuk performa produksi), ingat Elasticsearch bersifat **near real-time** (perlu ~1 detik sebelum data baru ikut ter-index di segmen yang bisa dicari).

## 8. Pengembangan Lanjutan (ide)

- Tambah autentikasi/JWT untuk endpoint admin (create/update/delete)
- Tambah index versioning / reindexing zero-downtime (alias index)
- Tambah `completion suggester` khusus untuk autocomplete berskala besar
- Tambah unit test (mis. dengan Jest) menggunakan Elasticsearch test container
- Scaling: tambah `number_of_shards`/`number_of_replicas` sesuai volume data & kebutuhan high-availability

---

## Lisensi

MIT
