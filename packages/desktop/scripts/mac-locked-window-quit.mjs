// Shows on a real macOS machine why "Restart to update" did not close the app: Electron cancels the
// whole quit when one window is not closable. Run: electron mac-locked-window-quit.mjs <locked|unlocked>
// Prints "quit" when app.quit() closed the app, "blocked" when it was still running 4 seconds later.
import { app, BrowserWindow } from "electron";

const mode = process.argv.at(-1);
app.on("window-all-closed", () => {});
app.on("will-quit", () => console.log("result=quit"));
await app.whenReady();
new BrowserWindow({ show: false });
const updateWindow = new BrowserWindow({ show: false });
updateWindow.setClosable(false);
if (mode === "unlocked") updateWindow.setClosable(true);
setTimeout(() => app.quit(), 500);
setTimeout(() => {
  console.log("result=blocked");
  app.exit(0);
}, 4500);
