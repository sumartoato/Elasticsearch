const productService = require('../services/productService');

// Setiap handler dibungkus try/catch dan meneruskan error ke middleware
// error handler global (lihat server.js) via next(err).

async function create(req, res, next) {
  try {
    const { name, category, price } = req.body;
    if (!name || !category || price === undefined) {
      return res.status(400).json({
        error: 'Field "name", "category", dan "price" wajib diisi.',
      });
    }
    const product = await productService.createProduct(req.body);
    res.status(201).json(product);
  } catch (err) {
    next(err);
  }
}

async function getById(req, res, next) {
  try {
    const product = await productService.getProductById(req.params.id);
    if (!product) {
      return res.status(404).json({ error: 'Produk tidak ditemukan.' });
    }
    res.json(product);
  } catch (err) {
    next(err);
  }
}

async function update(req, res, next) {
  try {
    const product = await productService.updateProduct(req.params.id, req.body);
    if (!product) {
      return res.status(404).json({ error: 'Produk tidak ditemukan.' });
    }
    res.json(product);
  } catch (err) {
    next(err);
  }
}

async function remove(req, res, next) {
  try {
    const deleted = await productService.deleteProduct(req.params.id);
    if (!deleted) {
      return res.status(404).json({ error: 'Produk tidak ditemukan.' });
    }
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}

async function list(req, res, next) {
  try {
    const { page, limit } = req.query;
    const result = await productService.listProducts({ page, limit });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

async function search(req, res, next) {
  try {
    const { q, category, minPrice, maxPrice, page, limit } = req.query;
    const result = await productService.searchProducts({
      q,
      category,
      minPrice,
      maxPrice,
      page,
      limit,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

async function autocomplete(req, res, next) {
  try {
    const { q, size } = req.query;
    const suggestions = await productService.autocompleteProducts(q, size);
    res.json(suggestions);
  } catch (err) {
    next(err);
  }
}

async function bulkCreate(req, res, next) {
  try {
    const { products } = req.body;
    if (!Array.isArray(products)) {
      return res.status(400).json({ error: 'Body harus berisi array "products".' });
    }
    const result = await productService.bulkInsertProducts(products);
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  create,
  getById,
  update,
  remove,
  list,
  search,
  autocomplete,
  bulkCreate,
};
