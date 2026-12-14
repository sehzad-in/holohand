import { makeVideos } from './synthetic/make-videos.mjs';

export default async function globalSetup() {
  await makeVideos();
}
