const router = require("./routes");
const worker = require("./worker");

module.exports = {
  router,
  startWorker: worker.startWorker,
  stopWorker: worker.stopWorker,
  worker,
};
