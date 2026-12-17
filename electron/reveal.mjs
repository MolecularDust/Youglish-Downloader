export function shellRevealPath(file, platform = process.platform) {
  if (platform !== "win32") return file;

  // Rust canonicalizes Windows paths with a verbatim prefix. Explorer expects a drive or UNC path.
  return file
    .replace(/^\\\\\?\\UNC\\/i, "\\\\")
    .replace(/^\\\\\?\\(?=[a-z]:\\)/i, "");
}
