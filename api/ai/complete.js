// NBook — Vercel serverless function. Real Claude completions for the writing/AI features
// (outline generation, chapter drafting, rewrite/continue/summarize, and the editor's free-form
// AI panel). ANTHROPIC_API_KEY lives only in Vercel's server environment variables — the client
// never sees it, only calls this same-origin /api/ai/complete endpoint. Same pattern as
// api/tripo/*.js: every action degrades to a clear "not_configured" response instead of
// crashing or faking a result when the key isn't set.
const Anthropic = require('@anthropic-ai/sdk');

const MODEL = 'claude-opus-5';

// Per-action token ceilings, kept modest so a single request comfortably finishes within a
// serverless function's execution window instead of needing client-facing streaming.
const MAX_TOKENS = {
  outline: 3000,
  chapter_draft: 4000,
  rewrite: 2000,
  summarize: 1000,
  continue: 1500,
  title: 200,
  chat: 1500,
};

const BASE_SYSTEM = 'Та монгол хэлээр ном бичихэд туслах мэргэжлийн редактор, зохиолч туслах юм. '
  + 'Хариултаа үргэлж монгол хэлээр, байгалийн, уран сайхны хэллэгээр өг. Тайлбар, урьдчилсан үг хэлэлгүй, шууд хүссэн агуулгыг өг.';

const SYSTEM_BY_ACTION = {
  outline: BASE_SYSTEM + ' Номын төлөвлөгөө (outline) зохиох даалгавар өгөгдөнө. '
    + 'ЗӨВХӨН доорх бүтэцтэй, өөр юу ч үгүй, цэвэр JSON массив буцаа (markdown код блок, тайлбар үгүй): '
    + '[{"title":"Бүлгийн нэр","summary":"1-2 өгүүлбэр агуулгын товч"}, ...]',
  chapter_draft: BASE_SYSTEM + ' Тухайн бүлгийн бүтэн ноорог хувилбарыг бич. Зөвхөн бүлгийн агуулгыг HTML <p> тэгүүдээр бич (жишээ нь: <p>Эхний догол мөр...</p><p>Хоёр дахь догол мөр...</p>). Гарчиг, тайлбар, markdown бүү нэм.',
  rewrite: BASE_SYSTEM + ' Өгөгдсөн текстийг сайжруулж, дахин бич. Зөвхөн сайжруулсан текстийг буцаа, тайлбар бүү нэм.',
  summarize: BASE_SYSTEM + ' Өгөгдсөн текстийг товч, тодорхой хураангуйла.',
  continue: BASE_SYSTEM + ' Өгөгдсөн текстийн үргэлжлэлийг, ижил хэв маяг, өнгө аясаар бич. Зөвхөн үргэлжлэлийг буцаа.',
  title: BASE_SYSTEM + ' Өгөгдсөн агуулгад тохирсон 3-5 гарчгийн санал өг, мөр бүрт нэгийг, дугаарлалгүйгээр.',
  chat: BASE_SYSTEM + ' Хэрэглэгчийн асуултад ном бичихэд тустай, тодорхой хариулт өг.',
};

function buildUserPrompt(action, input) {
  input = input || {};
  switch (action) {
    case 'outline': {
      const parts = [
        'Номын санаа: ' + (input.idea || ''),
        input.genre ? 'Жанр: ' + input.genre : '',
        input.audience ? 'Зорилтот уншигч: ' + input.audience : '',
        input.tone ? 'Өнгө аяс: ' + input.tone : '',
        input.length ? 'Түвших урт: ' + input.length : '',
      ].filter(Boolean);
      return parts.join('\n') + '\n\nДээрх мэдээллийн дагуу номын бүлгийн жагсаалт (outline) гарга.';
    }
    case 'chapter_draft': {
      const parts = [
        input.bookTitle ? 'Номын нэр: ' + input.bookTitle : '',
        input.genre ? 'Жанр: ' + input.genre : '',
        'Бүлгийн нэр: ' + (input.chapterTitle || ''),
        input.chapterSummary ? 'Бүлгийн агуулга: ' + input.chapterSummary : '',
        input.tone ? 'Өнгө аяс: ' + input.tone : '',
        input.previousContext ? ('Өмнөх бүлгийн төгсгөл: ' + input.previousContext) : '',
      ].filter(Boolean);
      return parts.join('\n') + '\n\nДээрх бүлгийн бүтэн ноорог хувилбарыг бич.';
    }
    case 'rewrite':
      return (input.instruction ? ('Заавар: ' + input.instruction + '\n\n') : '')
        + 'Текст:\n' + (input.text || '');
    case 'summarize':
      return 'Текст:\n' + (input.text || '');
    case 'continue':
      return 'Одоогийн текст:\n' + (input.text || '');
    case 'title':
      return 'Агуулга:\n' + (input.text || '');
    case 'chat':
      return (input.context ? ('Контекст: ' + input.context + '\n\n') : '') + (input.prompt || '');
    default:
      return '';
  }
}

function stripJsonFence(text) {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  return fenced ? fenced[1].trim() : text.trim();
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'method_not_allowed' });
    return;
  }

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    res.status(503).json({ error: 'not_configured', message: 'ANTHROPIC_API_KEY тохируулагдаагүй байна. Vercel → Settings → Environment Variables-д нэмнэ үү.' });
    return;
  }

  const { action, input } = req.body || {};
  if (!action || !MAX_TOKENS[action]) {
    res.status(400).json({ error: 'invalid_action' });
    return;
  }

  // The field each action actually needs content in — checked directly, since the assembled
  // prompt always has non-empty label text ("Текст:\n") even when the real field is blank.
  const REQUIRED_FIELD = { outline: 'idea', chapter_draft: 'chapterTitle', rewrite: 'text', summarize: 'text', continue: 'text', title: 'text', chat: 'prompt' };
  const requiredField = REQUIRED_FIELD[action];
  if (requiredField && (!input || !input[requiredField] || !String(input[requiredField]).trim())) {
    res.status(400).json({ error: 'empty_input' });
    return;
  }

  const userPrompt = buildUserPrompt(action, input);
  if (!userPrompt || !userPrompt.trim()) {
    res.status(400).json({ error: 'empty_input' });
    return;
  }
  if (userPrompt.length > 20000) {
    res.status(400).json({ error: 'input_too_long', message: 'Оролт хэт урт байна.' });
    return;
  }

  try {
    const client = new Anthropic({ apiKey });
    const stream = client.messages.stream({
      model: MODEL,
      max_tokens: MAX_TOKENS[action],
      output_config: { effort: 'medium' },
      system: SYSTEM_BY_ACTION[action],
      messages: [{ role: 'user', content: userPrompt }],
    });
    const message = await stream.finalMessage();

    if (message.stop_reason === 'refusal') {
      res.status(200).json({ error: 'refused', message: 'AI энэ хүсэлтийг биелүүлж чадсангүй.' });
      return;
    }

    const text = message.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n');

    if (action === 'outline') {
      let outline;
      try {
        outline = JSON.parse(stripJsonFence(text));
        if (!Array.isArray(outline)) throw new Error('not an array');
      } catch (parseErr) {
        res.status(502).json({ error: 'parse_failed', message: 'Outline боловсруулахад алдаа гарлаа.', raw: text.slice(0, 500) });
        return;
      }
      res.status(200).json({ outline });
      return;
    }

    res.status(200).json({ text, stopReason: message.stop_reason });
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) {
      res.status(502).json({ error: 'upstream_auth_failed', message: 'ANTHROPIC_API_KEY буруу байна.' });
    } else if (err instanceof Anthropic.RateLimitError) {
      res.status(429).json({ error: 'rate_limited', message: 'Хэт олон хүсэлт. Түр хүлээгээд дахин оролдоно уу.' });
    } else if (err instanceof Anthropic.BadRequestError) {
      res.status(502).json({ error: 'upstream_bad_request', message: String(err.message || err) });
    } else if (err instanceof Anthropic.APIError) {
      res.status(502).json({ error: 'upstream_api_error', message: String(err.message || err) });
    } else {
      console.error('NBook: AI completion failed —', err);
      res.status(502).json({ error: 'completion_failed', message: String((err && err.message) || err) });
    }
  }
};
