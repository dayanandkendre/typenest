module.exports = {
  content: {
    relative: true,
    files: [
      '../js/layout.js',
      '../../arcade/**/index.html',
      '../../vocab-word-defender/index.html',
    ],
    transform: {
      html: source => [...source.matchAll(/<(nav|footer) id="tn-static-[^>]+>.*?<\/\1>/gs)]
        .map(([markup]) => markup).join('\n'),
    },
  },
  corePlugins: { preflight: false },
};
