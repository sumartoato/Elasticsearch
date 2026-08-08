/**
 * Definisi index Elasticsearch untuk data "product".
 *
 * settings:
 *  - number_of_shards / number_of_replicas: disetel kecil karena ini contoh
 *    untuk development. Di production jumlah shard disesuaikan volume data.
 *  - analyzer kustom "autocomplete_analyzer" dipakai untuk field yang butuh
 *    pencarian "prefix" (ketikan sebagian kata) memakai edge_ngram filter.
 *
 * mappings:
 *  - "name": disimpan sebagai `text` (dianalisis/di-tokenisasi untuk full-text
 *    search) TAPI juga punya sub-field `name.keyword` (tidak dianalisis) untuk
 *    keperluan sorting & exact match, serta sub-field `name.autocomplete`
 *    untuk saran pencarian.
 *  - "description": `text` biasa, dianalisis dengan analyzer standard.
 *  - "category" & "tags": `keyword` karena dipakai untuk filter/aggregation
 *    (facet), bukan full-text search.
 *  - "price" & "stock": tipe numerik supaya bisa dipakai range query & sort.
 *  - "createdAt": tipe date.
 */
const INDEX_NAME = process.env.ELASTICSEARCH_INDEX || 'products';

const indexSettings = {
  settings: {
    number_of_shards: 1,
    number_of_replicas: 0,
    analysis: {
      filter: {
        autocomplete_filter: {
          type: 'edge_ngram',
          min_gram: 1,
          max_gram: 20,
        },
      },
      analyzer: {
        autocomplete_analyzer: {
          type: 'custom',
          tokenizer: 'standard',
          filter: ['lowercase', 'autocomplete_filter'],
        },
        autocomplete_search_analyzer: {
          type: 'custom',
          tokenizer: 'standard',
          filter: ['lowercase'],
        },
      },
    },
  },
  mappings: {
    properties: {
      name: {
        type: 'text',
        analyzer: 'standard',
        fields: {
          keyword: { type: 'keyword', ignore_above: 256 },
          autocomplete: {
            type: 'text',
            analyzer: 'autocomplete_analyzer',
            search_analyzer: 'autocomplete_search_analyzer',
          },
        },
      },
      description: { type: 'text', analyzer: 'standard' },
      category: { type: 'keyword' },
      tags: { type: 'keyword' },
      price: { type: 'float' },
      stock: { type: 'integer' },
      createdAt: { type: 'date' },
      updatedAt: { type: 'date' },
    },
  },
};

module.exports = { INDEX_NAME, indexSettings };
