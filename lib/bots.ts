// Known automated user agents. Named explicitly instead of a bare "bot" match,
// which would also hide real visitors on phones such as Cubot.
export const BOT_USER_AGENT =
  /HeadlessChrome|Googlebot|bingbot|Applebot|YandexBot|DuckDuckBot|Baiduspider|AhrefsBot|SemrushBot|MJ12bot|PetalBot|GPTBot|ClaudeBot|Bytespider|Twitterbot|Slackbot|Discordbot|TelegramBot|LinkedInBot|facebookexternalhit|WhatsApp|vercel-screenshot|Chrome-Lighthouse|crawler|spider|curl\/|Wget|python-requests|node-fetch|axios\//i
