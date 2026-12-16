import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { zipSync, strToU8 } from "fflate";

import { extractDocx, extractFileText, extractLegacyDoc, extractPptx } from "./fileExtraction.js";
import {
  ACCEPT_ATTRIBUTE,
  getAttachmentProblem,
  isSupportedFile,
  MAX_ATTACHMENT_BYTES,
} from "./fileFormats.js";
import { getFileDescriptor } from "./utils.js";

const fixture = (name) => readFileSync(fileURLToPath(new URL(`./__fixtures__/${name}`, import.meta.url)));
const fileFrom = (bytes, name, type = "") => new File([bytes], name, { type });

// Os fixtures são gerados pelo LibreOffice (docx, doc, xlsx, ods) e pelo python-pptx (pptx).
test("docx: extrai os parágrafos na ordem do documento", async () => {
  const { text } = await extractFileText(fileFrom(fixture("sample.docx"), "sample.docx"));
  assert.match(text, /Primeira linha de teste/);
  assert.match(text, /Segunda linha com acentuação: ação/);
  assert.ok(text.indexOf("Primeira") < text.indexOf("Segunda"));
});

test("docx: não apaga texto que contém < ou entidades XML", () => {
  const xml =
    '<w:document><w:body><w:p><w:r><w:t>a &lt; b &amp; c</w:t></w:r></w:p>' +
    '<w:p><w:r><w:t>tag &lt;w:t&gt; literal</w:t><w:tab/><w:t>fim</w:t></w:r></w:p></w:body></w:document>';
  const bytes = zipSync({ "word/document.xml": strToU8(xml) });
  assert.equal(extractDocx(bytes), "a < b & c\ntag <w:t> literal\tfim");
});

test("pptx: extrai o texto de cada slide em ordem", async () => {
  const { text } = await extractFileText(fileFrom(fixture("sample.pptx"), "sample.pptx"));
  assert.match(text, /--- Slide 1 ---[\s\S]*Slide de teste um[\s\S]*Texto do primeiro slide/);
  assert.match(text, /--- Slide 2 ---[\s\S]*Texto do segundo slide com ação/);
  assert.ok(text.indexOf("Slide 1") < text.indexOf("Slide 2"));
});

test("pptx: ordena slides com número de dois dígitos corretamente", () => {
  const slide = (n) => strToU8(`<p:sld><a:p><a:r><a:t>conteudo ${n}</a:t></a:r></a:p></p:sld>`);
  const bytes = zipSync({
    "ppt/slides/slide10.xml": slide(10),
    "ppt/slides/slide2.xml": slide(2),
  });
  const text = extractPptx(bytes);
  assert.ok(text.indexOf("conteudo 2") < text.indexOf("conteudo 10"));
});

test("xlsx: cada aba vira um bloco CSV com título", async () => {
  const { text } = await extractFileText(fileFrom(fixture("sample.xlsx"), "sample.xlsx"));
  assert.match(text, /## Planilha: /);
  assert.match(text, /Coluna A,Coluna B/);
  assert.match(text, /valor 1,valor 2/);
});

test("ods: lê a planilha OpenDocument com o mesmo extrator", async () => {
  const { text } = await extractFileText(fileFrom(fixture("sample.ods"), "sample.ods"));
  assert.match(text, /Coluna A,Coluna B/);
  assert.match(text, /valor 1,valor 2/);
});

test("doc antigo: recupera o texto e avisa que a extração é aproximada", async () => {
  const { text, notice } = await extractFileText(fileFrom(fixture("sample.doc"), "sample.doc"));
  assert.match(text, /Primeira linha de teste/);
  assert.match(text, /Segunda linha com acentuação/);
  assert.match(notice, /aproximada/);
  assert.match(notice, /\.docx/);
});

test("doc antigo: rejeita arquivo que não é OLE2", () => {
  assert.throws(() => extractLegacyDoc(strToU8("nao sou um doc")), /estrutura binária/);
});

test("arquivo Office corrompido gera erro com o nome do formato", async () => {
  await assert.rejects(
    extractFileText(fileFrom(strToU8("isto não é zip"), "quebrado.docx")),
    /não consegui ler este DOCX/
  );
});

test("texto e código são lidos como texto puro, sem aviso", async () => {
  const samples = {
    "script.py": "print('olá')",
    "main.c": "int main(void) { return 0; }",
    "main.cpp": "#include <vector>",
    "Program.cs": "class A {}",
    "main.go": "package main",
    "App.java": "class App {}",
    "index.php": "<?php echo 1;",
    "tarefa.rb": "puts 'oi'",
    "run.sh": "echo oi",
    "doc.tex": "\\section{Intro}",
    "app.js": "const a = 1;",
    "app.ts": "const b: number = 1;",
    "estilo.css": "body { color: red; }",
    "dados.json": '{"a":1}',
    "readme.md": "# Título",
    "notas.txt": "texto simples",
    "pagina.html": "<h1>Oi</h1>",
  };
  for (const [name, content] of Object.entries(samples)) {
    const result = await extractFileText(fileFrom(content, name, "text/plain"));
    assert.equal(result.text, content, name);
    assert.equal(result.notice, null, name);
  }
});

test("arquivo de texto vazio gera erro claro", async () => {
  await assert.rejects(extractFileText(fileFrom("   \n", "vazio.txt")), /não há texto extraível/);
});

test("todos os formatos pedidos são aceitos pelo compositor", () => {
  const requested = [
    "c", "cpp", "cs", "css", "doc", "docx", "go", "html", "java", "js", "json", "md", "pdf",
    "php", "pptx", "py", "rb", "sh", "tex", "ts", "txt", "xlsx", "ods", "csv", "tsv",
  ];
  for (const ext of requested) {
    const file = fileFrom("x", `arquivo.${ext}`);
    assert.equal(isSupportedFile(file), true, ext);
    assert.equal(getAttachmentProblem(file), null, ext);
    assert.ok(ACCEPT_ATTRIBUTE.includes(`.${ext}`), `accept sem .${ext}`);
  }
});

test("MIME de formatos Office e PDF bate com a descrição usada no chat", () => {
  assert.equal(getFileDescriptor(fileFrom("", "a.xlsx")).category, "office");
  assert.equal(getFileDescriptor(fileFrom("", "a.pptx")).label, "PPTX");
  assert.equal(getFileDescriptor(fileFrom("", "a.pdf", "application/pdf")).category, "pdf");
  assert.equal(getFileDescriptor(fileFrom("", "a.csv")).category, "csv");
});

test("formatos não suportados são recusados com mensagem", () => {
  const problem = getAttachmentProblem(fileFrom("x", "programa.exe", "application/x-msdownload"));
  assert.match(problem, /Formato não suportado \(\.exe\)/);
  assert.match(problem, /programa\.exe/);
});

test("arquivos acima do limite são recusados com o tamanho e o limite", () => {
  const big = { name: "grande.pdf", type: "application/pdf", size: MAX_ATTACHMENT_BYTES + 1 };
  const problem = getAttachmentProblem(big);
  assert.match(problem, /grande\.pdf/);
  assert.match(problem, /limite por arquivo é 10\.0 MB/);
});
