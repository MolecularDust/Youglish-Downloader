import Foundation

// Write a real Finder alias without automating Finder (also works on hosted build runners).
let destination = URL(fileURLWithPath: CommandLine.arguments[1])
let settings = URL(fileURLWithPath: "/System/Library/PreferencePanes/Security.prefPane")
let bookmark = try settings.bookmarkData(options: .suitableForBookmarkFile,
                                       includingResourceValuesForKeys: nil, relativeTo: nil)
try URL.writeBookmarkData(bookmark, to: destination)
