import { extractAbstract } from '@openreview/meta-extraction';
import { createApp } from './app.js';

const PORT = process.env.PORT || 8080;
createApp({ extractAbstract }).listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});
