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
