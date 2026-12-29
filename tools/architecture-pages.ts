// The feature branch already builds a sanitized roadmap. Replace only the
// existing architecture assets with the pinned generator output.
const path = "dist/cheetah-pages";
for (
  const name of [
    "architecture.html",
    "architecture.json",
    "architecture.svg",
    "modules.puml",
    "files.puml",
  ]
) {
  const source = "dist/architecture/" + name;
  const stat = await Deno.lstat(source);
  if (!stat.isFile || stat.isSymlink) throw Error("Invalid generated source");
  await Deno.copyFile(source, path + "/" + name);
}

for (const name of ["quality.html", "quality.json"]) {
  const source = "dist/quality/" + name;
  const stat = await Deno.lstat(source);
  if (!stat.isFile || stat.isSymlink) throw Error("Invalid generated source");
  await Deno.copyFile(source, path + "/" + name);
}
const nav =
  '<a href="./">← Roadmap</a> · <a href="./architecture.html">Architektur</a> · <a href="./quality.html">Codequalität</a> · <a href="./play/">Spielen (Solo)</a> · ';
for (const name of ["architecture.html", "quality.html"]) {
  const file = path + "/" + name;
  const html = await Deno.readTextFile(file);
  if (html.split("<nav>").length !== 2) {
    throw Error("Unexpected report navigation");
  }
  await Deno.writeTextFile(file, html.replace("<nav>", "<nav>" + nav));
}
