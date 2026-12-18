## Codeyzer Pass v4.0.6

<!-- summary -->
- The Chrome extension now connects to the app on Linux too.
- If an entry changes on two devices at the same time, the overwritten change isn't lost: it's kept on that device, and you can compare and restore it.
- The device window now shows the letters heading to that device and waiting on the way.
- Sturdier sync: many fixes for cloud mailboxes, removing devices and clock differences.
<!-- /summary -->

- On Linux the browser bridge is installed with the package; tested with Google Chrome on Ubuntu and Chromium on Fedora.
- On Mac, Windows and Linux the browser bridge only runs when the browser starts it and is talking to the browser; another program can't take its place.
- Settings › Browser connections lists each browser on its own line with its name and when it connected; you can remove any one of them.
- An entry that changed at the same time gets a note in the vault and in the entry's details: "Compare" shows both versions side by side, and you choose with "Restore this device's version" or "Keep the vault's version". For a deleted entry, "Bring it back" restores the overwritten edit.
- A device's status now says "Nothing to send from this device" instead of "Up to date": a device can only know that its own changes reached the other side.
- Large changes go through the cloud in several letters, and a failed upload no longer stops incoming letters. An entry that can't be read is now shown and can be deleted.
- Sync with your devices on 4.0.5 keeps working. The same-time change note appears once both devices are on 4.0.6.
