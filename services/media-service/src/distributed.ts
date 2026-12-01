export class LamportClock {
  private value: number;

  constructor(initial = 0) {
    this.value = initial;
  }

  tick(received?: number) {
    this.value = received === undefined ? this.value + 1 : Math.max(this.value, received) + 1;
    return this.value;
  }

  read() {
    return this.value;
  }
}

export function cloudinaryAdaptiveSources(playbackUrl: string) {
  if (!playbackUrl.includes('/upload/')) return [{ quality: 'source', url: playbackUrl }];
  return [
    { quality: '1080p', url: playbackUrl.replace('/upload/', '/upload/q_auto:good,w_1920/') },
    { quality: '720p', url: playbackUrl.replace('/upload/', '/upload/q_auto:good,w_1280/') },
    { quality: '480p', url: playbackUrl.replace('/upload/', '/upload/q_auto:eco,w_854/') },
  ];
}
