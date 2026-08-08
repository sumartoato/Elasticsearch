const express = require('express');
const controller = require('../controllers/productController');

const router = express.Router();

// Urutan penting: route statis/spesifik ("/search", "/autocomplete", "/bulk")
// harus didaftarkan SEBELUM route dinamis ("/:id"), supaya tidak tertangkap
// oleh "/:id" (mis. request ke /search jangan sampai dianggap id="search").
router.get('/search', controller.search);
router.get('/autocomplete', controller.autocomplete);
router.post('/bulk', controller.bulkCreate);

router.get('/', controller.list);
router.post('/', controller.create);
router.get('/:id', controller.getById);
router.put('/:id', controller.update);
router.delete('/:id', controller.remove);

module.exports = router;
