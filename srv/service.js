const cds = require('@sap/cds');

module.exports = class AdviceService extends cds.ApplicationService {
  async init() {
    const { items } = this.entities;

    // Read from .env (BAS): OLLAMA_URL=https://<your-ngrok>.ngrok-free.app, OLLAMA_MODEL=llama3.2
    const OLLAMA_BASE = 'https://nonsequestered-muhly-carrol.ngrok-free.dev';
    const MODEL       = 'llama3.2';

    // Tiny helper to call the local LLM via ngrok (Ollama /api/chat)
    const chat = async (messages, opts = {}) => {
      if (!OLLAMA_BASE) throw new Error('Set OLLAMA_URL in .env');
      const res = await fetch(`${OLLAMA_BASE}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: MODEL,
          stream: false,
          format: 'json',
          options: { temperature: 1, ...opts },
          messages
        })
      });
      if (!res.ok) throw new Error(`Ollama error: ${res.status} ${await res.text()}`);
      const data = await res.json();
      return data?.message?.content ?? '';
    };

    // --------------------------
    // Action: adviseUrgent(limit)
    // --------------------------
    this.on('adviseUrgent', async (req) => {
      // Default limit = 10 (CDS can't define defaults on action params, so do it here)
      const limit = Number.isInteger(req.data?.limit) ? req.data.limit : 10;

      // Keep context small: prioritize low stock, take top 100
      const itemss = await SELECT
        .from(items)
        .columns('sku', 'name', 'stock', 'reorderPoint', 'price', 'demandScore')
        .orderBy('stock asc')
        .limit(100);

      // Compact snapshot to reduce tokens
      const snapshot = itemss.map(({ sku, name, stock, reorderPoint, price, demandScore }) => ({
        sku, name, stock, reorderPoint, price: Number(price), demandScore
      }));

      const system = 'You are a replenishment assistant. Output JSON only—no prose.';
      const user = [
        `Given the inventory (array of {sku,name,stock,reorderPoint,price,demandScore}),`,
        `return a JSON object with a property "rows" containing up to ${limit} objects:`,
        `{sku,name,neededQty,urgency,reason,stock,reorderPoint,price}.`,
        `Rules:`,
        `- If stock <= reorderPoint => at least "SOON".`,
        `- If stock == 0 OR demandScore >= 80 => "URGENT".`,
        `- Else "NORMAL".`,
        `- neededQty should raise stock to ~1.5 * reorderPoint (cap at 100).`,
        `Inventory: ${JSON.stringify(snapshot)}`
      ].join('\n');

      const content = await chat(
        [{ role: 'system', content: system }, { role: 'user', content: user }]
      );

      // Parse JSON string from the model
      let payload;
      try { payload = JSON.parse(content); }
      catch { return req.error(500, 'AI returned non-JSON. Check prompt/model output.'); }

      return payload?.rows ?? [];
    });

    // ---------------------------------
    // Action: askInventory(question)
    // ---------------------------------
    this.on('askInventory', async (req) => {
      const question = req.data?.question || 'Which items are most urgent and why?';

      const itemss = await SELECT
        .from(items)
        .columns('sku', 'name', 'stock', 'reorderPoint', 'price', 'demandScore')
        .limit(100);

      const snapshot = itemss.map(({ sku, name, stock, reorderPoint, price, demandScore }) => ({
        sku, name, stock, reorderPoint, price: Number(price), demandScore
      }));

      const system = 'You answer questions about the provided store inventory and send data in {Item_name(name)-->item code(sku code)---> demand score} format in a simple message format not json or any other.';
      const user = `Inventory: ${JSON.stringify(snapshot)}\n\nQuestion: ${question}\nAnswer:`;

      // Free-form answer (no format: 'json' here)
      const res = await fetch(`${OLLAMA_BASE}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: MODEL,
          stream: false,
          options: { temperature: 1 },
          messages: [
            { role: 'system', content: system },
            { role: 'user',   content: user }
          ]
        })
      });

      if (!res.ok) return req.error(500, `Ollama error: ${res.status} ${await res.text()}`);
      const data = await res.json();
      return data?.message?.content || '';
    });

    return super.init();
  }
};