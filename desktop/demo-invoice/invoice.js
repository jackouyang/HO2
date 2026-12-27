const {toCents} = require('./money')
exports.total = (price, qty) => toCents(price) * qty
