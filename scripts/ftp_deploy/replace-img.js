const fs = require("fs");
const path = require("path");

const repo = process.env.REPO_NAME;
if (!repo) {
  console.error("❌ REPO_NAME env variable is not set!");
  process.exit(1);
}

const timestamp = Date.now();

function getFiles(dir) {
  let results = [];
  const list = fs.readdirSync(dir);

  list.forEach(file => {
    if ([".git", ".aw", "node_modules"].includes(file)) return;
    const filePath = path.join(dir, file);
    const stat = fs.lstatSync(filePath); // lstat: don't follow (possibly dangling) symlinks
    if (stat.isSymbolicLink()) return;

    if (stat.isDirectory()) {
      results = results.concat(getFiles(filePath));
    } else if (/\.(html|php)$/i.test(file)) {
      results.push(filePath);
    }
  });

  return results;
}

let files;
if (process.env.CHANGED_FILES && process.env.CHANGED_FILES.trim()) {
  files = process.env.CHANGED_FILES.trim().split(/\s+/).filter(f => fs.existsSync(f));
} else {
  files = getFiles(".");
}

files.forEach(file => {
  let content = fs.readFileSync(file, "utf8");

  const htmlFolder = path.dirname(file).replace(/^\.\//, "");
  console.log(`\n📄 Processing: ${file} (folder: ${htmlFolder})`);

  // -------------------------
  // Replace <img src="">
  // -------------------------
  content = content.replace(
    /<img\b([^>]*)\bsrc=(["'])([^"']+)\2/gi,
    (match, attrs, quote, src) => {
      if (/^https?:\/\//i.test(src)) return match; // external
      if (/\bno-cdn\b/i.test(attrs)) return match; // no-cdn

      // Determine path relative to repo — treat absolute paths (/img.webp)
      // the same as relative ones: resolve against the HTML file's folder.
      const normalizedSrc = src.replace(/^\/+/, "");
      let relativePath = path.join(htmlFolder, normalizedSrc).replace(/\\/g, "/");

      // Force .webp
      relativePath = relativePath.replace(/\.\w+$/i, ".webp");

      // Append timestamp if not already present
      const newSrc = /\?v=\d+/.test(relativePath)
        ? `https://d3j6ngx7p7lglj.cloudfront.net/${repo}/${relativePath}`
        : `https://d3j6ngx7p7lglj.cloudfront.net/${repo}/${relativePath}?v=${timestamp}`;

      return match.replace(src, newSrc);
    }
  );

  // -------------------------
  // Replace srcset
  // -------------------------
  content = content.replace(
    /srcset=(["'])([^"']+)\1/gi,
    (match, quote, srcset, offset, whole) => {
      // no-cdn on the enclosing tag
      const tagStart = whole.lastIndexOf("<", offset);
      const tagEnd = whole.indexOf(">", offset);
      const tag = whole.slice(tagStart, tagEnd === -1 ? undefined : tagEnd);
      if (tagStart !== -1 && /\bno-cdn\b/i.test(tag)) return match;

      const updated = srcset
        .split(",")
        .map(entry => {
          let [url, size] = entry.trim().split(/\s+/);
          if (/^https?:\/\//i.test(url)) return entry;

          const normalizedUrl = url.replace(/^\/+/, "");
          let relativePath = path.join(htmlFolder, normalizedUrl).replace(/\\/g, "/");

          // Force .webp
          relativePath = relativePath.replace(/\.\w+$/i, ".webp");

          const newUrl = /\?v=\d+/.test(relativePath)
            ? `https://d3j6ngx7p7lglj.cloudfront.net/${repo}/${relativePath}`
            : `https://d3j6ngx7p7lglj.cloudfront.net/${repo}/${relativePath}?v=${timestamp}`;

          return `${newUrl}${size ? " " + size : ""}`;
        })
        .join(", ");

      return `srcset=${quote}${updated}${quote}`;
    }
  );

  fs.writeFileSync(file, content, "utf8");
  console.log(`✅ Updated all images to .webp`);
});