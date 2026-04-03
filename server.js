/**
 * Appen Delivery Validator — Local API Server
 * Serves the HTML tool and proxies requests to the Anthropic API.
 * API key is stored in .env (never exposed to the browser).
 *
 * Usage:
 *   1. Add your key to .env:   ANTHROPIC_API_KEY=sk-ant-...
 *   2. npm install
 *   3. node server.js
 *   4. Open http://localhost:3001 in your browser
 */

require('dotenv').config();
const express = require('express');
const Anthropic = require('@anthropic-ai/sdk');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3001;

app.use(express.json({ limit: '10mb' }));
app.use(express.static(__dirname));   // serves json-validator.html

// ── Health check ──────────────────────────────────────────────────────────────
app.get('/api/status', (req, res) => {
  const hasKey = !!(process.env.ANTHROPIC_API_KEY);
  res.json({ ok: true, keyConfigured: hasKey });
});

// ── AI Analysis endpoint (streaming SSE) ─────────────────────────────────────
app.post('/api/analyze', async (req, res) => {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'ANTHROPIC_API_KEY is not set in .env' });
  }

  const { summary } = req.body;
  if (!summary) {
    return res.status(400).json({ error: 'Missing summary in request body' });
  }

  // Set up SSE response
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.flushHeaders();

  const client = new Anthropic({ apiKey });

  const prompt = buildPrompt(summary);

  try {
    const stream = await client.messages.stream({
      model: 'claude-opus-4-6',
      max_tokens: 2048,
      messages: [{ role: 'user', content: prompt }]
    });

    for await (const event of stream) {
      if (
        event.type === 'content_block_delta' &&
        event.delta?.type === 'text_delta' &&
        event.delta.text
      ) {
        res.write(`data: ${JSON.stringify({ text: event.delta.text })}\n\n`);
      }
    }

    res.write('data: [DONE]\n\n');
    res.end();
  } catch (err) {
    console.error('Anthropic API error:', err.message);
    res.write(`data: ${JSON.stringify({ error: err.message })}\n\n`);
    res.end();
  }
});

// ── Prompt builder ─────────────────────────────────────────────────────────────
function buildPrompt(summary) {
  return `You are a senior data strategist at Appen writing a client-facing delivery intelligence report. Your tone is authoritative, professional, and forward-looking — like a McKinsey or BCG analyst presenting findings to a C-suite audience.

IMPORTANT RULES:
- This report is 100% CLIENT FACING. Do NOT mention any errors, validation issues, data quality problems, missing fields, or anything negative.
- Focus entirely on what is valuable, insightful, and strategically significant in the delivery data.
- Be specific — use the exact numbers, field names, and categories from the data summary below.
- Write in flowing prose paragraphs, not bullet points, except for the Key Insights section where short labeled headers followed by paragraphs are preferred.
- Use bold for key metrics and important phrases.

DATA SUMMARY:
${JSON.stringify(summary, null, 2)}

Write the following three sections. Use markdown formatting (## for section headers, **bold** for emphasis):

## Executive Summary
Two to three paragraphs covering: what this delivery represents, its scale and scope, the distribution of annotation categories, quality indicators, and the overall delivery posture. Frame it as a confident delivery milestone that advances the client's AI program.

## Key Insights
Three to five labeled insights (each with a bold title followed by a paragraph). These should be specific observations drawn directly from the data — patterns, distributions, annotator characteristics, coverage depth, or anything noteworthy that a client would find valuable for model training decisions.

## Strategic Recommendations
Two to three forward-looking recommendations grounded in what the data shows — how to build on this delivery, what it positions the client to do next, how to maximize the value of this dataset for model training or evaluation.`;
}

// ── Start server ──────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log('');
  console.log('  ✅  Appen Delivery Validator server running');
  console.log(`  🌐  Open: http://localhost:${PORT}`);
  console.log(`  🔑  API key: ${process.env.ANTHROPIC_API_KEY ? 'configured ✓' : 'NOT SET — add to .env'}`);
  console.log('');
});
