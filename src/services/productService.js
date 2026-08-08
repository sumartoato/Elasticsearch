const { v4: uuidv4 } = require('uuid');
const { client } = require('../config/elasticsearch');
const { INDEX_NAME, indexSettings } = require('../config/indexMapping');

/**
 * Membuat index dengan mapping & settings custom jika belum ada.
 * Dipanggil sekali saat aplikasi start (lihat server.js).
 */
async function ensureIndexExists() {
  const exists = await client.indices.exists({ index: INDEX_NAME });
  if (!exists) {
    await client.indices.create({ index: INDEX_NAME, ...indexSettings });
    console.log(`[Elasticsearch] Index "${INDEX_NAME}" dibuat.`);
  } else {
    console.log(`[Elasticsearch] Index "${INDEX_NAME}" sudah ada, lanjut.`);
  }
}

/**
 * CREATE
 * client.index() akan menambah dokumen baru (atau menimpa jika id sudah ada).
 * refresh: 'wait_for' memastikan dokumen langsung bisa dicari begitu request
 * ini selesai -- berguna untuk demo/testing, tapi sebaiknya TIDAK dipakai
 * di production dengan traffic tinggi karena menambah latency tulis.
 */
async function createProduct(data) {
  const id = data.id || uuidv4();
  const now = new Date().toISOString();

  const document = {
    name: data.name,
    description: data.description || '',
    category: data.category,
    tags: data.tags || [],
    price: Number(data.price),
    stock: Number.isFinite(Number(data.stock)) ? Number(data.stock) : 0,
    createdAt: now,
    updatedAt: now,
  };

  await client.index({
    index: INDEX_NAME,
    id,
    document,
    refresh: 'wait_for',
  });

  return { id, ...document };
}

/**
 * READ (by id)
 * Elasticsearch GET by id mengambil dokumen langsung dari shard yang tepat
 * (via routing hash dari _id), jadi ini operasi O(1) -- bukan query/search.
 */
async function getProductById(id) {
  try {
    const result = await client.get({ index: INDEX_NAME, id });
    return { id: result._id, ...result._source };
  } catch (err) {
    if (err.meta?.statusCode === 404) return null;
    throw err;
  }
}

/**
 * UPDATE (partial update)
 * client.update() dengan `doc` melakukan merge partial: field yang tidak
 * disebut tidak berubah. Di balik layar ES sebenarnya mengambil dokumen lama,
 * menggabungkan (merge) field baru, lalu menulis ulang dokumen (index bersifat
 * immutable per-segment), tapi ini semua ditangani otomatis oleh Elasticsearch.
 */
async function updateProduct(id, data) {
  const doc = { ...data, updatedAt: new Date().toISOString() };
  delete doc.id;

  try {
    const result = await client.update({
      index: INDEX_NAME,
      id,
      doc,
      refresh: 'wait_for',
      _source: true, // minta ES menyertakan dokumen terbaru di response.get._source
    });
    return { id, ...result.get?._source };
  } catch (err) {
    if (err.meta?.statusCode === 404) return null;
    throw err;
  }
}

/**
 * DELETE
 */
async function deleteProduct(id) {
  try {
    await client.delete({ index: INDEX_NAME, id, refresh: 'wait_for' });
    return true;
  } catch (err) {
    if (err.meta?.statusCode === 404) return false;
    throw err;
  }
}

/**
 * LIST semua produk dengan pagination sederhana menggunakan from/size.
 * Catatan: from/size tidak efisien untuk deep pagination (from besar).
 * Untuk kasus itu, Elasticsearch punya `search_after` / scroll API.
 */
async function listProducts({ page = 1, limit = 10 } = {}) {
  const from = (Number(page) - 1) * Number(limit);

  const result = await client.search({
    index: INDEX_NAME,
    from,
    size: Number(limit),
    sort: [{ createdAt: 'desc' }],
    query: { match_all: {} },
  });

  return formatSearchResult(result, page, limit);
}

/**
 * FULL-TEXT SEARCH + FILTER + AGGREGATION (facet)
 *
 * Query DSL yang dibentuk di sini adalah `bool` query:
 *  - `must`: kondisi yang MEMPENGARUHI relevance score (_score). Di sini
 *    dipakai `multi_match` untuk mencari kata kunci di beberapa field
 *    sekaligus (name & description) dengan bobot (boost) berbeda -- field
 *    "name" diberi boost ^3 supaya kecocokan di judul lebih relevan
 *    daripada kecocokan di deskripsi.
 *  - `filter`: kondisi yang TIDAK mempengaruhi score (hanya include/exclude),
 *    sehingga bisa di-cache oleh Elasticsearch dan lebih cepat. Dipakai untuk
 *    filter kategori & rentang harga.
 *
 * `aggs` (aggregations) menghitung facet -- misalnya jumlah produk per
 * kategori dari hasil pencarian saat ini -- mirip fitur "filter samping"
 * di e-commerce (mis. Tokopedia/Shopee).
 */
async function searchProducts({
  q,
  category,
  minPrice,
  maxPrice,
  page = 1,
  limit = 10,
}) {
  const from = (Number(page) - 1) * Number(limit);

  const must = [];
  const filter = [];

  if (q && q.trim() !== '') {
    must.push({
      multi_match: {
        query: q,
        fields: ['name^3', 'description'],
        fuzziness: 'AUTO', // toleransi typo, mis. "laptp" tetap ketemu "laptop"
      },
    });
  } else {
    must.push({ match_all: {} });
  }

  if (category) {
    filter.push({ term: { category } });
  }

  if (minPrice !== undefined || maxPrice !== undefined) {
    const range = {};
    if (minPrice !== undefined) range.gte = Number(minPrice);
    if (maxPrice !== undefined) range.lte = Number(maxPrice);
    filter.push({ range: { price: range } });
  }

  const result = await client.search({
    index: INDEX_NAME,
    from,
    size: Number(limit),
    query: {
      bool: { must, filter },
    },
    aggs: {
      by_category: { terms: { field: 'category', size: 20 } },
      price_stats: { stats: { field: 'price' } },
    },
  });

  return formatSearchResult(result, page, limit, true);
}

/**
 * AUTOCOMPLETE / SUGGESTION
 * Memanfaatkan sub-field `name.autocomplete` yang di-indeks dengan
 * edge_ngram analyzer (lihat indexMapping.js), sehingga pencarian
 * "prefix" seperti mengetik huruf per huruf bisa langsung match.
 */
async function autocompleteProducts(q, size = 5) {
  if (!q || q.trim() === '') return [];

  const result = await client.search({
    index: INDEX_NAME,
    size: Number(size),
    _source: ['name', 'category', 'price'],
    query: {
      match: { 'name.autocomplete': q },
    },
  });

  return result.hits.hits.map((hit) => ({ id: hit._id, ...hit._source }));
}

/**
 * BULK INSERT
 * client.bulk() mengirim banyak operasi index dalam SATU request HTTP,
 * jauh lebih efisien daripada memanggil client.index() satu per satu
 * (mengurangi overhead network round-trip per dokumen).
 */
async function bulkInsertProducts(products) {
  if (!Array.isArray(products) || products.length === 0) {
    return { indexed: 0, errors: [] };
  }

  const now = new Date().toISOString();
  const operations = products.flatMap((p) => {
    const id = p.id || uuidv4();
    return [
      { index: { _index: INDEX_NAME, _id: id } },
      {
        name: p.name,
        description: p.description || '',
        category: p.category,
        tags: p.tags || [],
        price: Number(p.price),
        stock: Number(p.stock) || 0,
        createdAt: now,
        updatedAt: now,
      },
    ];
  });

  const bulkResponse = await client.bulk({ refresh: 'wait_for', operations });

  const errors = [];
  if (bulkResponse.errors) {
    bulkResponse.items.forEach((item, idx) => {
      const op = item.index;
      if (op && op.error) errors.push({ index: idx, error: op.error });
    });
  }

  return { indexed: products.length - errors.length, errors };
}

/**
 * Helper untuk merapikan bentuk response search Elasticsearch (yang cukup
 * verbose) menjadi bentuk JSON yang lebih ringkas untuk API konsumen.
 */
function formatSearchResult(result, page, limit, includeAggs = false) {
  const total =
    typeof result.hits.total === 'object'
      ? result.hits.total.value
      : result.hits.total;

  const data = result.hits.hits.map((hit) => ({
    id: hit._id,
    score: hit._score,
    ...hit._source,
  }));

  const response = {
    data,
    pagination: {
      page: Number(page),
      limit: Number(limit),
      total,
      totalPages: Math.ceil(total / Number(limit)),
    },
  };

  if (includeAggs && result.aggregations) {
    response.facets = {
      categories: result.aggregations.by_category.buckets.map((b) => ({
        category: b.key,
        count: b.doc_count,
      })),
      priceStats: result.aggregations.price_stats,
    };
  }

  return response;
}

module.exports = {
  ensureIndexExists,
  createProduct,
  getProductById,
  updateProduct,
  deleteProduct,
  listProducts,
  searchProducts,
  autocompleteProducts,
  bulkInsertProducts,
};
