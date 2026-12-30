const { chromium } = require("playwright-core");
const { build } = require("esbuild");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const {execFileSync} = require("node:child_process");

async function main() {
  const bundle = await build({
    stdin: {
      contents: 'export { default } from "./src/main"; export { TextPreview } from "./src/zhihu-preview";',
      resolveDir: process.cwd(),
    },
    bundle: true, write: false, format: "iife",
    globalName: "tested", platform: "node", external: ["obsidian", "electron", "@electron/remote", "node:*"]
  });
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "publish-zhihu-"));
  const browser = await chromium.launch({channel: "chrome", executablePath: process.env.CHROME_BIN || undefined});
  try {
    const page = await browser.newPage();
    await page.exposeFunction("writeBytes", (p, bytes) => fs.writeFile(p, Buffer.from(bytes), {flag:"wx"}));
    await page.exposeFunction("makeDir", p => fs.mkdir(p).catch(error => error.code));
    await page.exposeFunction("removeDir", p => fs.rmdir(p));
    await page.exposeFunction("renameFile", (p, to) => fs.rename(p, to));
    await page.exposeFunction("unlinkFile", p => fs.unlink(p));
    await page.evaluate(dir => {
      const el = HTMLElement.prototype;
      el.createEl = function(tag, options = {}) {
        const node = document.createElement(tag);
        node.className = options.cls || "";
        node.textContent = options.text || "";
        if (options.type) node.type = options.type;
        if (options.value !== undefined) node.value = options.value;
        for (const [name, value] of Object.entries(options.attr || {})) node.setAttribute(name, value);
        if (options.prepend) this.prepend(node);
        else this.append(node);
        return node;
      };
      el.createDiv = function(opts) { return this.createEl("div", opts); };
      el.createSpan = function(opts) { return this.createEl("span", opts); };
      el.setText = function(value) { this.textContent = value; };
      el.addClass = function(cls) { this.classList.add(cls); };
      el.empty = function() { this.replaceChildren(); };
      class Modal {
        constructor(app) {
          this.app = app;
          this.modalEl = document.body.createDiv({cls:"modal"});
          const close = this.modalEl.createDiv({cls:"modal-close-button", text:"×"});
          close.onclick = () => this.close();
          this.titleEl = this.modalEl.createEl("h2");
          this.contentEl = this.modalEl.createDiv({cls:"modal-content"});
        }
        open() { this.onOpen(); }
        close() { this.onClose(); this.modalEl.remove(); }
      }
      class Plugin {
        addCommand(cmd) { window.commands[cmd.id] = cmd; }
        registerEvent() {}
      }
      class MarkdownView {}
      class TFile {
        constructor(path, name, basename, extension) {
          this.path = path;
          this.name = name;
          this.basename = basename;
          this.extension = extension;
        }
      }
      window.TFile = TFile;
      window.testView = new MarkdownView();
      window.commands = {};
      window.notices = [];
      class Notice {
        constructor(message) {
          this.message = message;
          window.notices.push(message);
        }
      }
      window.imageBytes = encoded => Uint8Array.from(atob(encoded), c => c.charCodeAt(0)).buffer;
      window.localImage = imageBytes("iVBORw0KGgoAAAANSUhEUgAAAKAAAAAyAQMAAADhr0ImAAAAA1BMVEX/OBgdES2aAAAAEklEQVR4nGNgGAWjYBSMAnQAAAQaAAFzaGVZAAAAAElFTkSuQmCC");
      window.remoteImage = imageBytes("iVBORw0KGgoAAAANSUhEUgAAAEYAAABkAQMAAAABhNT6AAAAA1BMVEUgYP/XyP8QAAAAEUlEQVR4nGNgGAWjYBQMdwAAA+gAAbOm00YAAAAASUVORK5CYII=");
      const modules = {
        obsidian: {setIcon: (el, icon) => { el.dataset.icon = icon; }, Plugin, Modal, MarkdownView, TFile, Notice, getFrontMatterInfo: s => ({contentStart: s.match(/^---\n[\s\S]*?\n---\n/)?.[0].length || 0}),
          sanitizeHTMLToDom: html => document.createRange().createContextualFragment(html),
          requestUrl: async url => {
            if (url !== "https://example.org/blue.png") throw Error("下载失败");
            return {arrayBuffer: remoteImage, headers: {"content-type":"image/png"}};
          }},
        electron: {
          clipboard: {writeText: text => window.copied = text},
          shell: {
            openPath: async p => { window.openedPath = p; return ""; },
            showItemInFolder: p => { window.shownPath = p; },
          },
          remote: {getCurrentWindow() {}, dialog: {
            showOpenDialog: () => window.cancelFolder ? {canceled:true, filePaths:[]} : ({filePaths: [window.exportParent || dir]}),
            showSaveDialog: (_window, options) => {
              if (options.filters[0].extensions[0] !== "png") return {filePath: dir + "/article.docx"};
              window.lastLongSave = options;
              return window.cancelLongSave ? {canceled:true} : {filePath: dir + "/article-long.png"};
            },
          }}},
        "node:path": {join: (...parts) => parts.join("/")},
        "node:crypto": {randomUUID: () => "test-temp"},
        "node:fs/promises": {
          mkdir: async p => {
            const code = await window.makeDir(p);
            if (code) throw Object.assign(new Error(code), {code});
          },
          rmdir: window.removeDir,
          writeFile: (p,b) => window.writeBytes(p, Array.from(b)), rename: window.renameFile, unlink: window.unlinkFile,
        },
      };
      window.Buffer = {from: data => new Uint8Array(data)};
      window.require = name => modules[name];
    }, dir);
    await page.addScriptTag({content: bundle.outputFiles[0].text});
    await page.evaluate(() => {
      const view = window.testView;
      view.file = {basename:"验收样本", path:"验收样本.md"};
      view.editor = {getValue: () => window.source};
      view.getMode = () => "source";
      window.plugin = new tested.default();
      window.plugin.app = {
        workspace: {getActiveViewOfType: () => view, on: (event, callback) => { if (event === "file-menu") window.fileMenu = callback; }},
        metadataCache: {getFirstLinkpathDest: p => {
          if (p === "缺图.png") return null;
          if (p === "参考笔记") return { path: "参考笔记.md", name: "参考笔记.md", extension: "md" };
          return { path: p, name: p.split("/").pop(), extension: p.split(".").pop() };
        }},
        vault: {
          on(event, callback) { if (event === "modify") window.vaultModified = callback; },
          readBinary: f => f.path === "损坏.png" ? new ArrayBuffer(2) : f.path === "dirB/dup.png" ? remoteImage : localImage,
          cachedRead: async f => window.vaultNotes?.[f.path] ?? window.source,
        }
      };
      plugin.onload();
    });
    const entries = await page.evaluate(() => {
      const menuTitles = [];
      window.menuActions = {};
      const menu = {addItem: create => {
        let title = "";
        create({
          setTitle(value) { title = value; menuTitles.push(value); return this; },
          setIcon() { return this; },
          onClick(callback) {
            window.menuActions[title] = callback;
            if (title === "一稿成刊") window.openFromMenu = callback;
          },
        });
      }};
      window.fileMenu(menu, testView.file, "more-options", {view:testView});
      return {commands: Object.entries(commands).map(([id, cmd]) => [id, cmd.name]), menuTitles};
    });
    assert.deepEqual(entries, {
      commands: [["export-note", "打开预览"], ["export-article", "导出文章"]],
      menuTitles: ["一稿成刊", "导出文章"],
    });
    await page.evaluate(() => { window.source = "# 验收"; window.openFromMenu(); });
    await page.getByRole("heading", {name:"一稿成刊（Draft to Pages）"}).waitFor();
    await page.evaluate(() => plugin.onunload());

    const open = async source => page.evaluate(s => {
      window.zhihuPreview?.close();
      const {contentStart} = require("obsidian").getFrontMatterInfo(s);
      window.zhihuPreview = new tested.TextPreview(plugin.app, testView.file, s.slice(contentStart), () => {});
      window.zhihuPreview.open();
    }, source);
    const click = label => page.getByRole("button", {name: label, exact: true}).click();
    const save = async () => {
      await click("生成知乎导入文档");
      await page.getByText(/已保存 |生成失败/).waitFor({timeout: 5000});
      assert.match(await page.locator(".pp-text-status").innerText(), /已保存 /);
      return execFileSync("unzip", ["-p", path.join(dir,"article.docx"), "word/document.xml"], {encoding:"utf8"});
    };
    await open("---\ntags: private\n---\n第一段。\n\n第二段。");
    await click("复制标题");
    assert.equal(await page.evaluate(() => copied), "验收样本");
    let xml = await save();
    assert.match(xml,/第一段。[\s\S]*第二段。/);
    assert.doesNotMatch(xml,/private|<w:drawing>/);
    await open("![[一.png]]");
    assert.equal((await save()).match(/<w:drawing>/g).length, 1);
    await open("# 图文分发验收\n\n## 准备材料\n\n1. 整理**原稿**\n   - 对照*资料*\n\n> 引用示例。\n\n参见[示例网站](https://example.org/)和[[内部/参考|记录]]。\n\n![[本地/红.png|120]]\n\n图一：红色横条。\n\n- 核对第二张图。\n\n![蓝](https://example.org/blue.png)\n\n图二：蓝色竖条。\n\n![[本地/红.png]]\n\n图三：再次出现的红色横条。");
    const firstPicture = page.locator(".pp-text-preview img").first();
    await firstPicture.locator("xpath=self::*[@src]").waitFor();
    assert.equal(await firstPicture.getAttribute("width"), "120");
    assert.equal(await page.locator(".pp-text-preview a").getAttribute("href"), "https://example.org/");
    await click("复制标题");
    assert.equal(await page.evaluate(() => copied), "图文分发验收");
    xml = await save();
    assert.match(xml,/w:hyperlink/);
    assert.match(xml,/w:numPr/);
    assert.doesNotMatch(xml,/图文分发验收|内部\/|【配图/);
    assert.match(xml,/<w:drawing>[\s\S]*图一：[\s\S]*核对第二张图。[\s\S]*<w:drawing>[\s\S]*图二：[\s\S]*<w:drawing>[\s\S]*图三：/);
    const embedded = [...xml.matchAll(/r:embed="([^"]+)"/g)].map(m => m[1]);
    assert.equal(embedded.length,3);
    const rels = execFileSync("unzip", ["-p",path.join(dir,"article.docx"),"word/_rels/document.xml.rels"],{encoding:"utf8"});
    const media = embedded.map(id => rels.match(new RegExp('Id="' + id + '"[^>]*Target="([^"]+)"'))[1]);
    assert.equal(media[0], media[2]);
    assert.notEqual(media[0], media[1]);
    for (const [i,key] of ["localImage","remoteImage"].entries()) {
      const bytes = execFileSync("unzip", ["-p",path.join(dir,"article.docx"),"word/"+media[i]]);
      assert.deepEqual([...bytes], await page.evaluate(k=>Array.from(new Uint8Array(window[k])),key));
    }
    await open(Array(20).fill("![[一.png]]").join("\n\n"));
    assert.equal((await save()).match(/<w:drawing>/g).length,20);
    await open("![[缺图.png]]\n\n![[损坏.png]]\n\n![](https://example.org/missing)");
    await page.getByRole("button",{name:"重新读取配图"}).waitFor();
    assert.equal(await page.getByText("生成知乎导入文档").count(),0);
    const failures = await page.locator(".pp-text-status").innerText();
    assert.match(failures,/配图 1：缺图.png/);
    assert.match(failures,/配图 2：损坏.png/);
    assert.match(failures,/配图 3：https:.*下载失败/);
    await open("![[缺图.png]]");
    await page.evaluate(() => plugin.app.metadataCache.getFirstLinkpathDest = p => ({path:p,extension:"png"}));
    await click("重新读取配图");
    assert.equal((await save()).match(/<w:drawing>/g).length,1);
    console.log("知乎 DOCX 用例通过：纯文字、单图、20 图、本地和网络图、重复引用、损坏和重试。");
    await page.evaluate(() => window.zhihuPreview.close());
    await verifyCovers(page, dir);
    await verifyLongImage(page, dir);
    await verifyPreviewReuse(page);
    await verifyArticleExport(page, dir);
  } finally { await browser.close(); await fs.rm(dir,{recursive:true,force:true}); }
}

function openPicturePreview(page, source) {
  return page.evaluate(s => {
    plugin.onunload();
    window.source = s;
    commands["export-note"].checkCallback(false);
  }, source);
}

async function previewBytes(image) {
  return Buffer.from(await image.evaluate(async el => {
    const blob = await (await fetch(el.src)).blob();
    return new Promise(resolve => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result.split(",")[1]);
      reader.readAsDataURL(blob);
    });
  }), "base64");
}

async function verifyCovers(page, dir) {
  const title = "Obsidian 笔记，怎么排成小红书图文？";
  const open = source => openPicturePreview(page, source);
  await page.addStyleTag({path: "styles.css"});
  await open("# " + title + "\n\n## 准备工作\n\n![[一.png]]\n\n![蓝](https://example.org/blue.png)\n\n" + "校对正文分页。".repeat(240));
  await page.getByRole("heading", {name:"一稿成刊（Draft to Pages）"}).waitFor();
  const exportButton = page.getByRole("button", {name: "导出全部"});
  const toggle = page.getByRole("checkbox", {name: "添加封面"});
  const selectTemplate = name => page.getByRole("button", {name, exact:true}).click();
  const coverTab = page.getByRole("tab", {name:"封面设置"});
  const templateTab = page.getByRole("tab", {name:"正文模板"});
  const cover = page.locator('.pp-preview-image[alt="封面"][src]');
  const body = page.locator('.pp-thumbnails .pp-thumbnail:not([aria-label="封面"]) img');
  const heading = page.getByRole("textbox", {name: "封面标题"});
  const subtitle = page.getByRole("textbox", {name: "副标题（可选）"});
  const choice = page.getByRole("combobox", {name: "封面配图"});
  const localInput = page.locator('.pp-cover-images input[type="file"]');
  const ready = () => page.waitForFunction(() => document.querySelector(".pp-toolbar .mod-cta")?.disabled === false);
  const sources = () => body.evaluateAll(images => images.map(image => image.src));
  const exportPages = async () => {
    await exportButton.click();
    await page.getByRole("button", {name: "打开文件夹"}).waitFor();
  };

  await ready();
  await coverTab.click();
  assert.equal(await toggle.isChecked(), false);
  const bodySources = await sources();
  assert.ok(bodySources.length > 1);
  const bodyFirst = await previewBytes(body.first());
  await toggle.check();
  await ready();
  assert.equal(await heading.inputValue(), title);
  assert.equal(await page.locator('.pp-cover-templates [aria-pressed="true"]').innerText(), "大字标题");
  await subtitle.fill("从 Markdown 到分页图片");
  await ready();
  const statement = await previewBytes(cover);
  assert.equal(statement.readUInt32BE(16), 2160);
  assert.equal(statement.readUInt32BE(20), 2880);
  assert.equal(await page.locator(".pp-preview-image").getAttribute("alt"), "封面");
  await exportPages();
  const withCover = path.join(dir, "验收样本");
  assert.deepEqual(await fs.readFile(path.join(withCover, "001.png")), statement);
  assert.deepEqual(await fs.readFile(path.join(withCover, "002.png")), bodyFirst);

  await selectTemplate("截图导读");
  await ready();
  assert.equal(await choice.inputValue(), "0");
  const screenshot = await previewBytes(cover);
  await choice.selectOption("1");
  await ready();
  assert.notDeepEqual(await previewBytes(cover), screenshot);
  await selectTemplate("杂志图封");
  await ready();
  assert.equal(await choice.inputValue(), "1");
  assert.equal(await heading.inputValue(), title);
  assert.equal(await subtitle.inputValue(), "从 Markdown 到分页图片");
  assert.notDeepEqual(await previewBytes(cover), screenshot);

  for (const longTitle of ["特别长的封面标题".repeat(20), "unbrokenword".repeat(35)]) {
    await heading.fill(longTitle);
    await page.locator(".pp-cover-editor").getByText("标题太长，请缩短到三行以内。").waitFor();
    assert.equal(await exportButton.isDisabled(), true);
    assert.equal(await cover.count(), 0);
  }
  await heading.fill(title);
  await ready();
  await localInput.setInputFiles({name: "损坏.png", mimeType: "image/png", buffer: Buffer.from("broken")});
  await page.locator(".pp-cover-editor").getByText("无法读取这张封面配图，请重新选图。").waitFor();
  assert.equal(await exportButton.isDisabled(), true);
  const png = Buffer.from(await page.evaluate(() => Array.from(new Uint8Array(localImage))));
  await localInput.setInputFiles({name: "封面专用.png", mimeType: "image/png", buffer: png});
  await ready();
  assert.equal(await choice.locator("option:checked").innerText(), "封面专用.png");
  assert.deepEqual(await sources(), bodySources);

  // Hold a local decode in flight, then switch template before it finishes.
  await page.evaluate(() => {
    const decode = Image.prototype.decode;
    Image.prototype.decode = async function () {
      Image.prototype.decode = decode;
      await new Promise(resolve => { window.releaseCoverDecode = resolve; });
      try { await decode.call(this); }
      finally { window.coverDecodeFinished = true; }
    };
  });
  await localInput.setInputFiles({name: "慢图.png", mimeType: "image/png", buffer: png});
  await page.waitForFunction(() => !!window.releaseCoverDecode);
  assert.equal(await exportButton.isDisabled(), true);
  await selectTemplate("大字标题");
  await ready();
  const current = await cover.getAttribute("src");
  await page.evaluate(() => window.releaseCoverDecode());
  await page.waitForFunction(() => window.coverDecodeFinished);
  assert.equal(await cover.getAttribute("src"), current);
  assert.deepEqual(await previewBytes(cover), statement);
  assert.deepEqual(await sources(), bodySources);

  await toggle.uncheck();
  await exportPages();
  const withoutCover = path.join(dir, "验收样本 (2)");
  assert.deepEqual(await fs.readFile(path.join(withoutCover, "001.png")), bodyFirst);
  assert.equal((await fs.readdir(withoutCover)).length, bodySources.length);

  await open("只有正文，标题使用文件名。");
  await ready();
  await coverTab.click();
  assert.equal(await toggle.isChecked(), false);
  await toggle.check();
  await ready();
  assert.equal(await heading.inputValue(), "验收样本");
  await selectTemplate("截图导读");
  await page.locator(".pp-cover-editor").getByText("请选择一张封面配图。").waitFor();
  assert.equal(await exportButton.isDisabled(), true);
  await localInput.setInputFiles({name: "纯文字笔记的封面.png", mimeType:"image/png", buffer:png});
  await ready();
  const localCover = await cover.getAttribute("src");
  const classicPages = await sources();
  await templateTab.click();
  await selectTemplate("暖纸便签");
  await ready();
  assert.equal(await cover.getAttribute("src"), localCover);
  assert.notDeepEqual(await sources(), classicPages);
  await open("---\nauthor: 排除属性\n---\n# 排除标题77\n\n汉字 AB 123，😀。\n\n![[private.png]]\n\n## 小节\n\n- 数字9");
  await ready();
  const cards = page.getByRole("group", {name:"正文模板"}).getByRole("button");
  assert.equal(await cards.count(), 5);
  assert.equal(await cards.locator(".pp-template-sample").count(), 10);
  await coverTab.click();
  await toggle.check();
  await ready();
  const author = page.getByRole("textbox", {name:"作者（可选）"});
  const reading = page.getByRole("checkbox", {name:"显示字数与预计阅读时间"});
  assert.equal(await reading.isChecked(), false);
  await page.evaluate(() => {
    const frame = document.querySelector(".pp-cover-measure").contentDocument;
    new MutationObserver(changes => {
      const added = changes.flatMap(change => Array.from(change.addedNodes));
      const cover = added.find(node => node.classList?.contains("cover"));
      if (cover) window.latestMetadata = [...cover.querySelectorAll(".cover-meta span")].map(span => span.textContent);
    }).observe(frame.body, {childList:true});
  });
  const name = "跑".repeat(19) + "👨‍👩‍👧‍👦";
  await author.fill(name);
  await reading.check();
  await ready();
  assert.deepEqual(await page.evaluate(() => latestMetadata), [name, "12 字 · 预计 1 分钟"]);
  await author.fill(name + "者");
  await page.locator(".pp-cover-editor").getByText("作者最多输入 20 个字符。").waitFor();
  assert.equal(await exportButton.isDisabled(), true);
  await author.fill("海边跑者");
  await selectTemplate("柿红");
  await ready();
  const customStatement = await previewBytes(cover);

  await selectTemplate("全幅照片");
  await ready();
  assert.equal(await author.inputValue(), "海边跑者");
  assert.equal(await reading.isChecked(), true);
  assert.equal(await choice.inputValue(), "0");
  const xCrop = page.getByRole("combobox", {name:"水平裁切"});
  const yCrop = page.getByRole("combobox", {name:"垂直裁切"});
  assert.equal(await xCrop.inputValue(), "center");
  assert.equal(await yCrop.inputValue(), "center");
  const bands = async wide => Buffer.from(await page.evaluate(wide => {
    const canvas = document.createElement("canvas");
    canvas.width = wide ? 600 : 150;
    canvas.height = wide ? 150 : 600;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ff0000";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#0000ff";
    if (wide) ctx.fillRect(canvas.width / 2, 0, canvas.width / 2, canvas.height);
    else ctx.fillRect(0, canvas.height / 2, canvas.width, canvas.height / 2);
    return canvas.toDataURL().split(",")[1];
  }, wide), "base64");
  const topPixel = () => cover.evaluate(async img => {
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img, 1000, 120, 1, 1, 0, 0, 1, 1);
    return [...ctx.getImageData(0, 0, 1, 1).data];
  });
  for (const [wide, control, first, last] of [[true, xCrop, "left", "right"], [false, yCrop, "top", "bottom"]]) {
    await localInput.setInputFiles({name: "裁切.png", mimeType:"image/png", buffer:await bands(wide)});
    await control.selectOption(first);
    await ready();
    assert.deepEqual(await topPixel(), [255, 0, 0, 255]);
    await control.selectOption(last);
    await ready();
    assert.deepEqual(await topPixel(), [0, 0, 255, 255]);
  }
  await selectTemplate("暮蓝");
  await ready();
  await selectTemplate("截图导读");
  await ready();
  assert.equal(await xCrop.isVisible(), false);
  await selectTemplate("大字标题");
  await ready();
  assert.deepEqual(await previewBytes(cover), customStatement);
  assert.equal(await page.getByRole("button", {name:"柿红"}).getAttribute("aria-pressed"), "true");
  await selectTemplate("全幅照片");
  await selectTemplate("棕影");
  await selectTemplate("暮蓝");
  await ready();
  assert.equal(await xCrop.inputValue(), "right");
  assert.equal(await yCrop.inputValue(), "bottom");
  const latest = await previewBytes(cover);
  assert.equal(latest.readUInt32BE(16), 2160);
  assert.equal(latest.readUInt32BE(20), 2880);
  await exportPages();
  assert.deepEqual(await fs.readFile(path.join(dir, "验收样本 (3)", "001.png")), latest);
  console.log("封面用例通过：四个模板、配色、作者与字数、横竖图裁切、并发切换及导出顺序。");
}

async function verifyLongImage(page, dir) {
  await openPicturePreview(page, "# 河岸散步路线与图文记录\n\n## 路线选择\n\n- ==上游路线==\n- 下游路线\n\n> 雨后的小路有积水。\n\n![[一.png]]\n\n"
    + "沿河往返，记录每一段路的情况。".repeat(120) + "\n\n![蓝](https://example.org/blue.png)\n\n末尾图注");
  const choose = name => page.getByRole("button", {name, exact:true}).click();
  const longMode = page.getByRole("button", {name:"整篇长图", exact:true});
  const pageMode = page.getByRole("button", {name:"分页图片", exact:true});
  const warm = page.getByRole("button", {name:"暖纸便签"});
  const coverTab = page.getByRole("tab", {name:"封面设置"});
  const templateTab = page.getByRole("tab", {name:"正文模板"});
  const coverThumb = page.getByRole("button", {name:"封面", exact:true});
  const thumbs = page.getByRole("group", {name:"页面缩略图"});
  const stage = page.getByRole("region", {name:"图片预览"});
  const largeImage = stage.locator(".pp-preview-image");
  const coverToggle = page.getByRole("checkbox", {name:"添加封面"});
  const cover = page.locator('.pp-preview-image[alt="封面"][src]');
  const coverTitle = page.getByRole("textbox", {name:"封面标题"});
  const longPreview = page.getByRole("img", {name:"文章长图"});
  const feed = page.getByRole("region", {name:"双列信息流"});
  const feedImage = feed.getByRole("img", {name:"信息流首图"});
  const openNote = feed.getByRole("button", {name:"打开笔记详情"});
  const detail = page.getByRole("region", {name:"笔记详情"});
  const detailImage = detail.locator("img");
  const back = detail.getByRole("button", {name:/返回信息流/});
  const reading = page.getByRole("region", {name:"公众号文章"});
  const ready = () => page.waitForFunction(() => document.querySelector(".pp-toolbar .mod-cta")?.disabled === false);
  await ready();
  assert.equal(await pageMode.getAttribute("aria-pressed"), "true");
  for (const width of [1400, 881, 761, 620, 390]) {
    await page.setViewportSize({width, height:800});
    const close = page.locator(".pp-workspace-modal .modal-close-button");
    const bounds = await close.boundingBox();
    const save = await page.locator(".pp-toolbar .mod-cta").boundingBox();
    assert.ok(save.x + save.width + 16 <= bounds.x || save.y >= bounds.y + bounds.height, "关闭按钮与导出按钮重叠 " + width);
    await close.click({trial:true});
    await page.locator(".pp-toolbar .mod-cta").click({trial:true});
  }
  await page.setViewportSize({width:1280,height:800});
  await warm.click();
  await ready();
  await thumbs.getByRole("button", {name:"第 2 页"}).click();
  assert.equal(await largeImage.getAttribute("alt"), "第 2 页");
  assert.equal(await stage.locator(".pp-peek-left img").getAttribute("src"),
    await thumbs.locator("img").first().getAttribute("src"));
  await stage.locator(".pp-peek-left").click();
  assert.equal(await largeImage.getAttribute("alt"), "第 1 页");
  await stage.locator(".pp-peek-right").click();
  assert.equal(await largeImage.getAttribute("alt"), "第 2 页");
  await stage.press("ArrowLeft");
  assert.equal(await largeImage.getAttribute("alt"), "第 1 页");
  await page.getByRole("button", {name:"下一页", exact:true}).click();
  assert.equal(await largeImage.getAttribute("alt"), "第 2 页");
  const fit = await largeImage.boundingBox();
  await choose("适合宽度");
  assert.ok((await largeImage.boundingBox()).width > fit.width);
  const first = await thumbs.getByRole("button", {name:"第 1 页"}).locator("img").getAttribute("src");
  const second = await largeImage.getAttribute("src");
  await choose("公众号预览");
  const stats = reading.locator(".pp-reading-meta");
  assert.equal(await stats.isVisible(), false);
  assert.equal(await reading.getByText("公众号预览", {exact:true}).count(), 0);
  assert.equal(await stage.isVisible(), false);
  assert.equal(await reading.getByRole("heading", {level:1}).innerText(), "河岸散步路线与图文记录");
  assert.equal(await reading.locator("ul > li > mark").innerText(), "上游路线");
  assert.equal(await reading.locator("blockquote").innerText(), "雨后的小路有积水。");
  await reading.locator("img[src]").first().evaluate(img => img.decode());
  assert.ok(await reading.locator("img").first().evaluate(img =>
    Math.abs(img.width / img.height - img.naturalWidth / img.naturalHeight) < .08));
  assert.equal(await reading.locator("mark").evaluate(mark => {
    const range = mark.ownerDocument.createRange();
    range.selectNodeContents(mark);
    const selection = mark.ownerDocument.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    const text = selection.toString();
    selection.removeAllRanges();
    return getComputedStyle(mark).userSelect === "none" ? "" : text;
  }), "上游路线");
  assert.ok(await reading.evaluate(el => {
    el.scrollTop = el.scrollHeight;
    const ending = el.querySelector("p:last-child").getBoundingClientRect();
    return el.scrollTop > 0 && ending.bottom <= el.getBoundingClientRect().bottom;
  }));
  await choose("小红书预览");
  assert.equal(await stage.isVisible(), false);
  assert.equal(await thumbs.isVisible(), false);
  assert.equal(await feedImage.getAttribute("src"), first);
  assert.equal(await feed.locator(".pp-feed-title").innerText(), "河岸散步路线与图文记录");
  const columns = await feed.locator(".pp-feed-column").evaluateAll(items => items.map(el => el.getBoundingClientRect().left));
  assert.ok(columns[0] < columns[1]);
  await openNote.press("Enter");
  assert.equal(await feed.isVisible(), false);
  assert.equal(await detailImage.getAttribute("src"), first);
  await detail.getByRole("button", {name:"下一张"}).click();
  assert.equal(await detailImage.getAttribute("src"), second);
  await detail.getByRole("button", {name:"下一张"}).press("ArrowLeft");
  assert.equal(await detailImage.getAttribute("src"), first);
  const swipe = {pointerType:"touch", pointerId:1, isPrimary:true, clientY:100};
  await detailImage.dispatchEvent("pointerdown", {...swipe, clientX:180});
  await detailImage.dispatchEvent("pointerup", {...swipe, clientX:90});
  assert.equal(await detailImage.getAttribute("src"), second);
  await back.click();
  assert.equal(await feed.isVisible(), true);
  assert.ok(await openNote.evaluate(el => el === el.ownerDocument.activeElement));
  await choose("图片预览");
  assert.equal(await largeImage.getAttribute("alt"), "第 2 页");
  assert.ok((await largeImage.boundingBox()).width > fit.width);
  await choose("适合窗口");
  await choose("章节提纲");
  await ready();
  assert.equal(await largeImage.getAttribute("alt"), "第 2 页");
  await warm.click();
  await ready();
  await coverTab.click();
  await coverToggle.check();
  await ready();
  await choose("公众号预览");
  const countToggle = page.getByRole("checkbox", {name:"显示字数与预计阅读时间"});
  assert.equal(await stats.isVisible(), false);
  await countToggle.check();
  assert.match(await stats.innerText(), /^[0-9,]+ 字$/);
  await coverToggle.uncheck();
  assert.equal(await stats.isVisible(), false);
  await coverToggle.check();
  assert.equal(await stats.isVisible(), true);
  await countToggle.uncheck();
  assert.equal(await stats.isVisible(), false);
  await choose("图片预览");
  await coverTab.click();
  await coverTitle.fill("独立封面");
  await ready();
  const initialCoverSrc = await cover.getAttribute("src");
  await choose("小红书预览");
  assert.equal(await feedImage.getAttribute("src"), initialCoverSrc);
  await coverTitle.fill("");
  await feed.getByText("请输入封面标题。", {exact:true}).waitFor();
  assert.equal(await feedImage.count(), 0);
  assert.equal(await page.getByRole("button", {name:"导出全部"}).isDisabled(), true);
  await coverTitle.fill("独立封面");
  await ready();
  const coverSrc = await feedImage.getAttribute("src");
  assert.notEqual(coverSrc, initialCoverSrc);
  await openNote.click();
  assert.equal(await detailImage.getAttribute("src"), coverSrc);
  const firstBody = await page.locator('.pp-thumbnails button[aria-label="第 1 页"] img').getAttribute("src");
  await detail.getByRole("button", {name:"下一张"}).click();
  assert.equal(await detailImage.getAttribute("src"), firstBody);
  await detail.getByRole("button", {name:"上一张"}).click();
  await coverTitle.fill("");
  await detail.getByText("请输入封面标题。", {exact:true}).waitFor();
  assert.equal(await detailImage.isVisible(), false);
  await coverTitle.fill("独立封面");
  await ready();
  const latestCoverSrc = await detailImage.getAttribute("src");
  assert.notEqual(latestCoverSrc, coverSrc);
  await choose("图片预览");
  assert.equal(await largeImage.getAttribute("src"), latestCoverSrc);
  await coverTitle.press("ArrowRight");
  assert.equal(await largeImage.getAttribute("alt"), "封面");
  await thumbs.getByRole("button", {name:"第 2 页"}).click();
  await coverTab.click();
  assert.equal(await largeImage.getAttribute("alt"), "封面");
  await thumbs.getByRole("button", {name:"第 2 页"}).click();

  await longMode.click();
  await ready();
  assert.equal(await warm.getAttribute("aria-pressed"), "true");
  assert.equal(await longMode.getAttribute("aria-pressed"), "true");
  assert.equal(await cover.isVisible(), false);
  assert.equal(await coverToggle.isVisible(), false);
  assert.equal(await thumbs.isVisible(), false);
  await longPreview.evaluate(img => img.decode());
  assert.ok(await stage.evaluate(el => {
    el.scrollTop = el.scrollHeight;
    return el.scrollTop > 0 && el.scrollHeight - el.scrollTop - el.clientHeight < 2;
  }));
  const png = await previewBytes(longPreview);
  assert.equal(png.readUInt32BE(16), 2160);
  assert.ok(png.readUInt32BE(20) > 2880);
  assert.equal(await page.locator(".pp-status").innerText(), "2160 × " + png.readUInt32BE(20) + " px");
  const longSrc = await longPreview.getAttribute("src");
  await choose("小红书预览");
  assert.equal(await feedImage.getAttribute("src"), longSrc);
  assert.equal(await feed.getByText("长图仅展示顶部 3:4 区域").isVisible(), true);
  await openNote.click();
  assert.equal(await detailImage.getAttribute("src"), longSrc);
  assert.equal(await detail.getByRole("group", {name:"笔记翻图"}).isVisible(), false);
  await detailImage.evaluate(img => img.decode());
  assert.ok(await detail.evaluate(el => {
    el.scrollTop = el.scrollHeight;
    return el.scrollTop > 0 && el.scrollHeight - el.scrollTop - el.clientHeight < 2;
  }));
  await choose("图片预览");
  assert.ok(await stage.evaluate(el => el.scrollHeight - el.scrollTop - el.clientHeight < 2));

  await choose("经典白底");
  await ready();
  assert.notDeepEqual(await previewBytes(longPreview), png);
  // A return to the previous template should not allocate another long canvas.
  await page.evaluate(() => {
    const proto = document.querySelector("iframe.pp-measure:not(.pp-cover-measure)").contentWindow.HTMLCanvasElement.prototype;
    window.longEncodes = 0;
    const original = proto.toBlob;
    proto.toBlob = function(...args) {
      window.longEncodes++;
      return original.apply(this, args);
    };
  });
  await warm.click();
  await ready();
  assert.equal(await page.evaluate(() => longEncodes), 0);
  assert.deepEqual(await previewBytes(longPreview), png);
  const target = path.join(dir, "article-long.png");
  await page.evaluate(() => { window.cancelLongSave = true; });
  await choose("导出长图");
  await ready();
  assert.equal(await page.evaluate(() => lastLongSave.defaultPath), "验收样本-长图.png");
  await assert.rejects(fs.access(target), {code:"ENOENT"});
  await page.evaluate(() => { window.cancelLongSave = false; });
  await choose("导出长图");
  await page.getByText(/已导出长图/).waitFor();
  assert.deepEqual(await fs.readFile(target), png);
  await pageMode.click();
  await ready();
  assert.equal(await largeImage.getAttribute("alt"), "第 2 页");
  await coverTab.click();
  assert.equal(await coverToggle.isChecked(), true);
  assert.equal(await coverTitle.inputValue(), "独立封面");
  assert.equal(await cover.getAttribute("src"), latestCoverSrc);

  // Trigger the height guard without first rendering dozens of ordinary pages.
  await page.evaluate(() => {
    const doc = document.querySelector("iframe.pp-measure:not(.pp-cover-measure)").contentDocument;
    const style = doc.createElement("style");
    style.textContent = ".pp-long-page { min-height: 30001px; }";
    doc.head.append(style);
  });
  await longMode.click();
  await page.locator(".pp-toolbar .pp-status").filter({hasText:/文章太长，无法生成清晰的长图/}).waitFor();
  assert.equal(await page.getByRole("button", {name:"导出长图"}).isDisabled(), true);
  assert.equal(await longPreview.count(), 0);
  await pageMode.click();
  await ready();
  await coverThumb.click();
  assert.equal(await cover.isVisible(), true);
  await page.setViewportSize({width:760,height:580});
  assert.equal(await templateTab.isVisible(), false);
  await choose("设置");
  await coverTab.click();
  await choose("全幅照片");
  await ready();
  assert.ok(await page.locator(".pp-settings-panels").evaluate(el => el.scrollHeight > el.clientHeight));
  const drawer = await page.locator(".pp-settings").boundingBox();
  const preview = await largeImage.boundingBox();
  assert.ok(preview.x + preview.width <= drawer.x);
  await page.getByRole("button", {name:"关闭设置"}).press("Escape");
  assert.equal(await templateTab.isVisible(), false);
  assert.equal(await page.evaluate(() => document.activeElement.textContent), "设置");
  assert.equal(await page.getByRole("button", {name:"导出全部"}).isVisible(), true);
  await page.setViewportSize({width:390,height:660});
  await choose("小红书预览");
  assert.equal(await feedImage.getAttribute("src"), await cover.getAttribute("src"));
  assert.ok(await feed.evaluate(el => el.scrollWidth === el.clientWidth));
  await openNote.click();
  assert.ok(await detailImage.evaluate(img =>
    img.getBoundingClientRect().bottom <= img.closest(".pp-note-detail").getBoundingClientRect().bottom));
  await choose("公众号预览");
  assert.ok(await reading.evaluate(el => el.scrollWidth === el.clientWidth));
  await page.setViewportSize({width:1280, height:800});
  await templateTab.click();
  await ready();
  const paper = reading.locator(".pp-reading-paper");
  const colors = new Set();
  await reading.evaluate(el => { el.scrollTop = el.scrollHeight / 2; });
  for (const label of ["经典白底", "暖纸便签", "色块专栏", "方格手记", "章节提纲"]) {
    await page.getByRole("button", {name:label}).click();
    const style = await paper.evaluate(el => {
      const css = getComputedStyle(el);
      return [css.backgroundColor, css.backgroundImage, getComputedStyle(el.querySelector("h1")).backgroundColor];
    });
    colors.add(style[0]);
    if (label === "色块专栏") assert.equal(style[2], "rgb(30, 42, 74)");
    if (label === "方格手记") assert.match(style[1], /linear-gradient/);
    assert.ok(await reading.evaluate(el => el.scrollTop > 0 && el.scrollWidth === el.clientWidth));
    await ready();
  }
  assert.equal(colors.size, 5);
  await choose("图片预览");
  await choose("公众号预览");
  assert.equal(await paper.evaluate(el => getComputedStyle(el).backgroundColor), "rgb(245, 248, 251)");
  console.log("预览工作区用例通过：公众号阅读、小红书信息流与详情、图片浏览、长图保存与分页恢复。");
}

async function verifyPreviewReuse(page) {
  await page.setViewportSize({width:1280, height:800});
  await page.evaluate(() => {
    plugin.onunload();
    const { metadataCache, vault } = plugin.app;
    window.restoreVault = () => {
      metadataCache.getFirstLinkpathDest = originalLookup;
      vault.readBinary = originalRead;
      URL.createObjectURL = make;
      plugin.onunload();
    };
    const originalLookup = metadataCache.getFirstLinkpathDest;
    const originalRead = vault.readBinary;
    const make = URL.createObjectURL;
    window.bodyPNGs = [];
    URL.createObjectURL = function(blob) {
      if (blob.type === "image/png") bodyPNGs.push(blob);
      return make.call(this, blob);
    };
    window.reads = 0;
    window.version = 1;
    metadataCache.getFirstLinkpathDest = name => ({
      path:name, extension:"png", stat:{mtime:version, ctime:1, size:123}
    });
    vault.readBinary = () => { reads++; return version === 1 ? localImage : remoteImage; };
  });
  const ready = () => page.waitForFunction(() => document.querySelector(".pp-toolbar .mod-cta")?.disabled === false);
  const repeat = async source => {
    await page.evaluate(s => {
      for (const modal of [...plugin.previews]) modal.close();
      window.source = s;
      commands["export-note"].checkCallback(false);
    }, source);
    await ready();
    return page.evaluate(() => [reads, bodyPNGs.at(-1) === bodyPNGs[0]]);
  };
  try {
    const note = "# 速度测试\n\n![[同名.png]]";
    assert.deepEqual(await repeat(note), [1, true]);
    const first = await previewBytes(page.locator(".pp-preview-image"));
    assert.deepEqual(await repeat(note), [1, true]);
    assert.deepEqual(await previewBytes(page.locator(".pp-preview-image")), first);
    await page.getByRole("button", {name:"暖纸便签",exact:true}).click();
    await ready();
    assert.equal(await page.evaluate(() => bodyPNGs.at(-1) === bodyPNGs[0]), false);
    await page.getByRole("button", {name:"经典白底",exact:true}).click();
    await ready();
    assert.equal(await page.evaluate(() => bodyPNGs.at(-1) === bodyPNGs[0]), true);
    assert.deepEqual(await repeat(note + "\n\n正文变化"), [1, false]);
    await page.evaluate(() => { window.version++; });
    assert.deepEqual(await repeat(note), [2, false]);
    assert.notDeepEqual(await previewBytes(page.locator(".pp-preview-image")), first);
    await page.evaluate(() => { for (const modal of [...plugin.previews]) modal.close(); vaultModified(); });
    assert.deepEqual(await repeat(note), [3, false]);
    await page.evaluate(() => vaultModified());
    assert.deepEqual(await repeat(note), [4, false]);
    const network = "# 网络笔记\n\n![蓝](https://example.org/blue.png)";
    await repeat(network);
    const count = await page.evaluate(() => bodyPNGs.length);
    await repeat(network);
    assert.ok(await page.evaluate(() => bodyPNGs.length) > count);
    console.log("预览复用用例通过：重新打开、模板切换、笔记修改、附件变更、网络图片重新获取。");
  } finally { await page.evaluate(() => restoreVault()); }
}

async function verifyArticleExport(page, dir) {
  const exportRoot = path.join(dir, "article-exports");
  await fs.mkdir(exportRoot);
  await page.evaluate(root => {
    plugin.onunload();
    window.exportParent = root;
    window.notices = [];
    window.openedPath = null;
  }, exportRoot);

  // Restore standard metadataCache resolver after earlier tests mutated it.
  await page.evaluate(() => {
    plugin.app.metadataCache.getFirstLinkpathDest = p => {
      if (p === "缺图.png") return null;
      if (p === "参考笔记") return { path: "参考笔记.md", name: "参考笔记.md", extension: "md" };
      return { path: p, name: p.split("/").pop(), extension: p.split(".").pop() };
    };
  });

  // 1. Rich article via command palette: frontmatter, H1 title, wikilinks, spaces, remote img, code blocks, non-image embed.
  const richSource = [
    "---",
    "tags: [travel, walk]",
    "date: 2026-12-19",
    "---",
    "# 河岸散步路线与图文记录",
    "",
    "![[本地/红.png|120]]",
    "",
    "![[本地/红.png|红色横条|240]]",
    "",
    "![河岸](assets/Pasted%20image%201.png)",
    "",
    "![网络图](https://example.org/blue.png)",
    "",
    "![[参考笔记]]",
    "",
    "行内示例 `![[缺图.png]]` 与转义 \\![[缺图.png]]。",
    "",
    "```md",
    "![[缺图.png]]",
    "![伪图](缺图.png)",
    "```",
  ].join("\n");

  await page.evaluate(source => {
    window.source = source;
    window.notices = [];
    commands["export-article"].checkCallback(false);
  }, richSource);
  await page.waitForFunction(() => window.notices.length === 1);

  const firstDir = path.join(exportRoot, "河岸散步路线与图文记录");
  const firstMd = await fs.readFile(path.join(firstDir, "河岸散步路线与图文记录.md"), "utf8");
  assert.match(firstMd, /^---\ntags: \[travel, walk\]\ndate: 2026-12-19\n---\n# 河岸散步路线与图文记录/);
  assert.match(firstMd, /!\[\]\(Attachments\/红\.png\)/);
  assert.match(firstMd, /!\[红色横条\]\(Attachments\/红\.png\)/);
  assert.match(firstMd, /!\[河岸\]\(Attachments\/Pasted%20image%201\.png\)/);
  assert.match(firstMd, /!\[网络图\]\(https:\/\/example\.org\/blue\.png\)/);
  assert.match(firstMd, /!\[\[参考笔记\]\]/);
  assert.match(firstMd, /行内示例 `!\[\[缺图\.png\]\]` 与转义 \\!\[\[缺图\.png\]\]。/);
  assert.match(firstMd, /```md\n!\[\[缺图\.png\]\]\n!\[伪图\]\(缺图\.png\)\n```/);

  const firstAttachments = (await fs.readdir(path.join(firstDir, "Attachments"))).sort();
  assert.deepEqual(firstAttachments, ["Pasted image 1.png", "红.png"]);
  const localBytes = Buffer.from(await page.evaluate(() => Array.from(new Uint8Array(localImage))));
  const remoteBytes = Buffer.from(await page.evaluate(() => Array.from(new Uint8Array(remoteImage))));
  assert.deepEqual(await fs.readFile(path.join(firstDir, "Attachments", "红.png")), localBytes);
  assert.deepEqual(await fs.readFile(path.join(firstDir, "Attachments", "Pasted image 1.png")), localBytes);

  // Verify Notice fragment contains summary and open-folder button.
  const noticeInfo = await page.evaluate(() => {
    const notice = window.notices[0];
    const text = notice.textContent;
    notice.querySelector("button").click();
    return { text, openedPath: window.openedPath };
  });
  assert.match(noticeInfo.text, /已导出文章「河岸散步路线与图文记录」（2 张图片）/);
  assert.equal(noticeInfo.openedPath, firstDir);

  // 2. Second export of same title increments folder name to (2), markdown still uses article title.
  await page.evaluate(() => {
    window.notices = [];
    commands["export-article"].checkCallback(false);
  });
  await page.waitForFunction(() => window.notices.length === 1);
  const secondDir = path.join(exportRoot, "河岸散步路线与图文记录 (2)");
  assert.equal(await fs.readFile(path.join(secondDir, "河岸散步路线与图文记录.md"), "utf8"), firstMd);

  // 3. Fallback title (no H1) + pure text note -> uses file.basename & creates empty Attachments dir.
  await page.evaluate(() => {
    window.source = "---\nauthor: test\n---\n纯文字正文，没有一级标题。";
    window.notices = [];
    commands["export-article"].checkCallback(false);
  });
  await page.waitForFunction(() => window.notices.length === 1);
  const fallbackDir = path.join(exportRoot, "验收样本");
  assert.equal(
    await fs.readFile(path.join(fallbackDir, "验收样本.md"), "utf8"),
    "---\nauthor: test\n---\n纯文字正文，没有一级标题。",
  );
  assert.deepEqual(await fs.readdir(path.join(fallbackDir, "Attachments")), []);

  // 4. Duplicate basenames from different folders disambiguate cleanly.
  await page.evaluate(() => {
    window.source = "# 同名图测试\n\n![[dirA/dup.png]]\n\n![第二张](dirB/dup.png)";
    window.notices = [];
    commands["export-article"].checkCallback(false);
  });
  await page.waitForFunction(() => window.notices.length === 1);
  const dupDir = path.join(exportRoot, "同名图测试");
  const dupMd = await fs.readFile(path.join(dupDir, "同名图测试.md"), "utf8");
  assert.match(dupMd, /!\[\]\(Attachments\/dup\.png\)/);
  assert.match(dupMd, /!\[第二张\]\(Attachments\/dup%20%282%29\.png\)/);
  assert.deepEqual((await fs.readdir(path.join(dupDir, "Attachments"))).sort(), ["dup (2).png", "dup.png"]);
  assert.deepEqual(await fs.readFile(path.join(dupDir, "Attachments", "dup.png")), localBytes);
  assert.deepEqual(await fs.readFile(path.join(dupDir, "Attachments", "dup (2).png")), remoteBytes);

  // 5. Missing local image aborts export with error notice and creates no folder.
  const beforeMissing = (await fs.readdir(exportRoot)).sort();
  await page.evaluate(() => {
    window.source = "# 缺图文章\n\n![[缺图.png]]";
    window.notices = [];
    commands["export-article"].checkCallback(false);
  });
  await page.waitForFunction(() => window.notices.length === 1);
  const errNotice = await page.evaluate(() => String(window.notices[0]));
  assert.match(errNotice, /导出文章失败.*缺图\.png/);
  assert.deepEqual((await fs.readdir(exportRoot)).sort(), beforeMissing);

  // 6. File explorer right-click menu on a non-active markdown TFile exports via cachedRead.
  await page.evaluate(() => {
    const other = new window.TFile("notes/其他笔记.md", "其他笔记.md", "其他笔记", "md");
    window.vaultNotes = { "notes/其他笔记.md": "# 列表右键导出\n\n![[本地/红.png]]" };
    window.notices = [];
    const actions = {};
    const menu = { addItem: create => {
      let title = "";
      create({
        setTitle(value) { title = value; return this; },
        setIcon() { return this; },
        onClick(cb) { actions[title] = cb; },
      });
    }};
    window.fileMenu(menu, other, "file-explorer-context-menu", null);
    if (!actions["导出文章"] || actions["一稿成刊"]) throw new Error("unexpected file-explorer menu items");
    actions["导出文章"]();
  });
  await page.waitForFunction(() => window.notices.length === 1);
  const explorerDir = path.join(exportRoot, "列表右键导出");
  assert.match(await fs.readFile(path.join(explorerDir, "列表右键导出.md"), "utf8"), /!\[\]\(Attachments\/红\.png\)/);
  assert.deepEqual(await fs.readdir(path.join(explorerDir, "Attachments")), ["红.png"]);

  // 7. Preview modal toolbar "导出文章" button preserves frontmatter & opens folder.
  await page.setViewportSize({ width: 1280, height: 800 });
  await openPicturePreview(page, "---\nkeep: yes\n---\n# 弹窗导出测试\n\n![[本地/红.png]]");
  await page.waitForFunction(() => document.querySelector(".pp-toolbar .mod-cta")?.disabled === false);
  await page.evaluate(() => { window.openedPath = null; });
  await page.getByRole("button", { name: "导出文章", exact: true }).click();
  await page.locator(".pp-toolbar .pp-status").filter({ hasText: "已导出文章 · 1 张图片" }).waitFor();
  const modalDir = path.join(exportRoot, "弹窗导出测试");
  const modalMd = await fs.readFile(path.join(modalDir, "弹窗导出测试.md"), "utf8");
  assert.equal(modalMd, "---\nkeep: yes\n---\n# 弹窗导出测试\n\n![](Attachments/红.png)");
  await page.getByRole("button", { name: "打开文件夹", exact: true }).click();
  assert.equal(await page.evaluate(() => window.openedPath), modalDir);

  await page.evaluate(() => { window.exportParent = null; plugin.onunload(); });
  console.log("导出文章用例通过：标题命名、Attachments 附件、链接改写、重名去重、缺图拦截、菜单与预览弹窗入口。");
}

main().catch(e => {console.error(e); process.exitCode = 1;});
