import { load, CheerioAPI } from "cheerio";
import TurndownService from "turndown";

export function extractText($: CheerioAPI): string {
  return $("body").text().replace(/\s+/g, " ").trim();
}

export function extractLinks($: CheerioAPI, baseUrl: string) {
  return $("a")
    .map((_, el) => {
      const $el = $(el);
      const href = $el.attr("href");
      const text = $el.text().trim();
      if (!href) return null;
      try {
        return { text, url: new URL(href, baseUrl).href };
      } catch {
        return { text, url: href };
      }
    })
    .get()
    .filter(Boolean);
}

export function extractImages($: CheerioAPI, baseUrl: string) {
  return $("img")
    .map((_, el) => {
      const $el = $(el);
      const src = $el.attr("src") || $el.attr("data-src");
      const alt = $el.attr("alt") || "";
      const width = $el.attr("width");
      const height = $el.attr("height");
      if (!src) return null;
      try {
        return { alt, url: new URL(src, baseUrl).href, width, height };
      } catch {
        return { alt, url: src, width, height };
      }
    })
    .get()
    .filter(Boolean);
}

export function extractMetadata($: CheerioAPI) {
  const meta: Record<string, string> = {};
  $("meta").each((_, el) => {
    const $el = $(el);
    const name = $el.attr("name") || $el.attr("property") || $el.attr("itemprop");
    const content = $el.attr("content");
    if (name && content) meta[name] = content;
  });
  const jsonld: any[] = [];
  $('script[type="application/ld+json"]').each((_, el) => {
    try {
      jsonld.push(JSON.parse($(el).html() || "{}"));
    } catch {}
  });
  return { meta, jsonld, title: $("title").text().trim() };
}

export function toMarkdown($: CheerioAPI): string {
  const turndown = new TurndownService({ headingStyle: "atx" });
  return turndown.turndown($.html("body") || "");
}

export function extractTables($: CheerioAPI) {
  return $("table")
    .map((_, el) => {
      const $el = $(el);
      const rows: string[][] = [];
      $el.find("tr").each((_, tr) => {
        const cells: string[] = [];
        $(tr).find("th, td").each((_, td) => {
          cells.push($(td).text().trim());
        });
        if (cells.length) rows.push(cells);
      });
      return rows;
    })
    .get();
}

export function extractStructured($: CheerioAPI) {
  const structured: any = {};

  structured.products = $("article, .product, [itemtype*='Product']")
    .map((_, el) => {
      const $el = $(el);
      return {
        name: $el.find("h1,h2,h3,[itemprop='name']").first().text().trim(),
        price: $el.find("[itemprop='price'], .price").first().text().trim(),
        image: $el.find("img").first().attr("src"),
        url: $el.find("a").first().attr("href"),
      };
    })
    .get();

  structured.contacts = {
    emails: $("body")
      .text()
      .match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) ?? [],
    phones: $("body")
      .text()
      .match(/\+?\d[\d\s\-()]{7,}\d/g) ?? [],
  };

  return structured;
}

export function extractTextBlocks($: CheerioAPI) {
  const blocks: { tag: string; text: string }[] = [];
  $("h1,h2,h3,h4,h5,h6,p,li").each((_, el) => {
    const $el = $(el);
    const text = $el.text().trim();
    if (text) blocks.push({ tag: el.tagName.toLowerCase(), text });
  });
  return blocks;
}
