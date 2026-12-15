class ProductExistsError extends Error {}
class OutOfStockError extends Error {}

module.exports = { ProductExistsError, OutOfStockError };
