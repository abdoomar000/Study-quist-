// Vercel serverless function: keeps OPENAI_API_KEY on the server.
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const key = process.env.OPENAI_API_KEY;
  if (!key) return res.status(503).json({ error: "لم يتم إعداد مفتاح OpenAI على الخادم بعد." });

  try {
    const { action, text, count = 5 } = req.body || {};
    if (!["lesson", "quiz"].includes(action) || typeof text !== "string" || text.trim().length < 80) {
      return res.status(400).json({ error: "المحتوى المرسل غير كافٍ أو الطلب غير صحيح." });
    }
    if (text.length > 45000) return res.status(413).json({ error: "الجزء طويل جدًا. قسّمه إلى مراحل أصغر." });

    const instructions = `أنت مدرس جامعي ومصمم ألعاب تعليمية. التزم التزامًا صارمًا بالنص المرسل فقط. لا تخترع حقائق أو تفاصيل غير موجودة. حافظ على المصطلحات العلمية الإنجليزية، واشرح بالعربية المصرية الواضحة مع English بسيط. إذا كانت معلومة غير واضحة في المصدر فصرّح بذلك. أعد JSON صالحًا فقط دون Markdown.`;
    const task = action === "lesson"
      ? `حوّل النص إلى درس قصير في شكل مناقشة بين طالب وأستاذ. أعد JSON بهذا الشكل: {"title":"عنوان قصير","dialogue":[{"speaker":"student","ar":"جملة عربية","en":"English sentence"},{"speaker":"professor","ar":"شرح عربي دقيق","en":"Simple English explanation"}],"keyPoints":[{"term":"المصطلح كما ورد","explanation":"شرح من النص فقط"}],"sourceNote":"ملاحظة قصيرة إذا كان هناك غموض"}. اجعل الحوار مفيدًا ومترابطًا، من 4 إلى 8 تبادلات.`
      : `أنشئ ${Math.max(3, Math.min(8, Number(count) || 5))} أسئلة MCQ تختبر الفهم من النص فقط. أعد JSON بهذا الشكل: {"questions":[{"question":"السؤال بالعربية مع المصطلح الإنجليزي عند الحاجة","options":["اختيار أ","اختيار ب","اختيار ج","اختيار د"],"answerIndex":0,"explanation":"لماذا هذه الإجابة صحيحة وفق النص"}]}. يجب أن تكون الإجابة الصحيحة واحدة فقط، ووزّع answerIndex عشوائيًا بين 0 و3. اجعل المشتتات معقولة لكن لا تقدم معلومة خارج النص.`;

    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": `Bearer ${key}` },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL || "gpt-5.5",
        instructions,
        input: task + "\\n\\nمحتوى المحاضرة:\\n" + text,
        max_output_tokens: action === "lesson" ? 2200 : 2400
      })
    });
    const data = await response.json();
    if (!response.ok) {
      console.error("OpenAI API error", data);
      return res.status(response.status === 429 ? 429 : 502).json({ error: "تعذر على محرك الذكاء الاصطناعي إكمال الطلب. راجع رصيد API أو إعدادات المفتاح." });
    }
    const output = (data.output || []).flatMap(item => item.content || []).find(part => part.type === "output_text")?.text;
    if (!output) return res.status(502).json({ error: "لم يصل رد نصي من محرك الذكاء الاصطناعي." });
    const cleaned = output.replace(/^\u0060\u0060\u0060(?:json)?\\s*/i, "").replace(/\\s*\u0060\u0060\u0060$/, "");
    return res.status(200).json(JSON.parse(cleaned));
  } catch (error) {
    console.error("Study API error", error);
    return res.status(500).json({ error: "حدث خطأ أثناء تجهيز الدرس. حاول مرة أخرى." });
  }
}
