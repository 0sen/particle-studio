// Guide page: the prompts to copy, and the copy buttons.

export const PROMPTS = [
  {
    title: 'A scroll hero',
    text: 'Use the particle-sculpture skill to add a hero to my homepage: a sculpture that morphs from a seed into a tree as the visitor scrolls, with my headline and button on the left. Take the particle colours and background from my site\'s existing palette, and keep the section looking right where WebGL is not available.',
  },
  {
    title: 'My logo as particles',
    text: 'Use the particle-sculpture skill. Turn my logo at [./public/logo.svg] into a particle shape and morph it into the [globe] from the library. Put it in the [About] section in side mode, about 70vh tall, using my brand colours [#112233, #ff6644].',
  },
  {
    title: 'A model from Sketchfab',
    text: 'I downloaded a 3D model from Sketchfab to [./downloads/rocket.glb]. It is "[Rocket]" by [Jane Doe], [https://sketchfab.com/3d-models/...], licensed CC BY 4.0. Use the particle-sculpture skill to bake it into a shape, morph the lightbulb into it on my [Services] page, and add the required credit line to the site footer.',
  },
  {
    title: 'An export from the studio',
    text: 'I exported particle-sculpture.zip from Particle Studio and saved it at [./downloads/particle-sculpture.zip]. Use the particle-sculpture skill to unzip it into my site\'s static folder and place the sculpture [behind the hero heading] on [index.html]. Add any credit the export\'s CREDITS.txt asks for.',
  },
  {
    title: 'Change the look',
    text: 'Use the particle-sculpture skill to restyle the sculpture on my page: rings and dots instead of triangles, colours grouped in strong bands, about 200 background glyphs for depth, and the swirl hover effect. Keep the two shapes as they are.',
  },
  {
    title: 'In a framework',
    text: 'My site is built with [Next.js / Astro / React + Vite]. Use the particle-sculpture skill to add a [heart] to [home] sculpture as a reusable component that loads only in the browser, and show me where the static files went.',
  },
  {
    title: 'Drive it with my own control',
    text: 'Use the particle-sculpture skill to add a [key] to [shield] sculpture to my [Security] page, and connect it to the three step buttons already on that page: step 1 shows the key, step 2 is halfway, step 3 shows the shield, with a smooth move between them.',
  },
  {
    title: 'Check an existing one',
    text: 'Use the particle-sculpture skill to review the particle sculpture already on my site. Check the file paths, that a scroll sculpture stays pinned, the fallback image, how it behaves on a phone and with reduced motion, and that any required model credit is shown. Fix what is wrong and tell me what you changed.',
  },
];

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Clipboard access can be refused (an insecure page, or permission denied); fall back to a selection.
    const area = Object.assign(document.createElement('textarea'), { value: text });
    area.setAttribute('readonly', '');
    area.style.cssText = 'position:fixed;opacity:0';
    document.body.append(area);
    area.select();
    const done = document.execCommand('copy');
    area.remove();
    return done;
  }
}

function wireCopy(button, getText) {
  const label = button.textContent;
  let timer = 0;
  button.addEventListener('click', async () => {
    const done = await copyText(getText());
    button.textContent = done ? 'Copied' : 'Copy failed';
    button.dataset.state = done ? 'done' : 'failed';
    clearTimeout(timer);
    timer = setTimeout(() => { button.textContent = label; delete button.dataset.state; }, 1800);
  });
}

if (typeof document !== 'undefined') {
  const list = document.querySelector('#prompt-list');
  for (const prompt of PROMPTS) {
    const card = document.createElement('article');
    card.className = 'prompt';
    const title = Object.assign(document.createElement('h3'), { textContent: prompt.title });
    const text = Object.assign(document.createElement('p'), { textContent: prompt.text });
    const button = Object.assign(document.createElement('button'), { type: 'button', className: 'btn copy', textContent: 'Copy prompt' });
    button.setAttribute('aria-label', `Copy prompt: ${prompt.title}`);
    wireCopy(button, () => prompt.text);
    card.append(title, text, button);
    list.append(card);
  }
  for (const button of document.querySelectorAll('[data-copy]')) {
    wireCopy(button, () => document.getElementById(button.dataset.copy).textContent);
  }
}
