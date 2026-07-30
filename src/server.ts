import { createApp } from "./app.js";
import { PORT } from "./env.js";

createApp().listen(PORT, () => {
  console.log(`allfamilytree-rls-demo listening on http://localhost:${PORT}`);
});
