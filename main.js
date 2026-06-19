/* main.js */

// ── Header shadow on scroll ────────────────────────────────────
const header = document.querySelector('.site-header');
window.addEventListener('scroll', () => {
  header.classList.toggle('has-shadow', window.scrollY > 4);
}, { passive: true });

// ── Mobile nav toggle ──────────────────────────────────────────
const toggle  = document.querySelector('.nav-toggle');
const navMenu = document.querySelector('.nav-menu');

toggle.addEventListener('click', () => {
  const open = navMenu.classList.toggle('open');
  toggle.setAttribute('aria-expanded', String(open));
});

// Close when any nav link is clicked
navMenu.querySelectorAll('a').forEach(a =>
  a.addEventListener('click', () => {
    navMenu.classList.remove('open');
    toggle.setAttribute('aria-expanded', 'false');
  })
);

// ── Highlight active nav link on scroll ────────────────────────
const navLinks = document.querySelectorAll('.nav-links a');
const sections = document.querySelectorAll('section[id]');

const sectionObserver = new IntersectionObserver(entries => {
  entries.forEach(entry => {
    if (entry.isIntersecting) {
      navLinks.forEach(a =>
        a.classList.toggle('active',
          a.getAttribute('href') === '#' + entry.target.id
        )
      );
    }
  });
}, { rootMargin: '-20% 0px -70% 0px' });

sections.forEach(s => sectionObserver.observe(s));

// ── Ligand hydrogen bonds (geometric estimate) ─────────────────
// 3Dmol does not detect H-bonds, so approximate them as polar heavy-atom
// (N/O) contacts between the ligand and protein within a distance cutoff,
// drawn as yellow dashed cylinders.
function drawLigandHBonds(viewer, protModel, ligModel, ligandResn) {
  const MIN = 2.4, MAX = 3.5;            // donor–acceptor distance window (Å)
  const polar = { elem: ['N', 'O'] };

  const protAtoms = protModel.selectedAtoms({ ...polar, hetflag: false });
  const ligAtoms = ligModel
    ? ligModel.selectedAtoms(polar)
    : viewer.selectedAtoms({ ...polar, resn: ligandResn });

  for (const lig of ligAtoms) {
    for (const pro of protAtoms) {
      const dx = lig.x - pro.x, dy = lig.y - pro.y, dz = lig.z - pro.z;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d >= MIN && d <= MAX) {
        viewer.addCylinder({
          start: { x: lig.x, y: lig.y, z: lig.z },
          end: { x: pro.x, y: pro.y, z: pro.z },
          radius: 0.05,
          dashed: true,
          dashLength: 0.25,
          gapLength: 0.2,
          fromCap: 1,
          toCap: 1,
          color: 'yellow'
        });
      }
    }
  }
}

// ── 3Dmol structure viewers ────────────────────────────────────
document.querySelectorAll('.mol-viewer').forEach(async el => {
  const viewer = $3Dmol.createViewer(el, { backgroundColor: '#0f1021' });

  try {
    const res = await fetch(el.dataset.pdb);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.text();

    // keepH so explicit hydrogens survive parsing (3Dmol strips them by default)
    const protModel = viewer.addModel(data, 'pdb', { keepH: true });
    viewer.setStyle({}, { cartoon: { color: 'spectrum' } });
    // Sidechain carbons as grey sticks (keep CA, drop backbone carbonyl C)
    viewer.addStyle(
      { hetflag: false, elem: 'C', not: { atom: ['C'] } },
      { stick: { radius: 0.16, color: '0xcccccc' } }
    );
    // Sidechain heteroatoms (N/O/S) as element-colored sticks (drop backbone N/O)
    viewer.addStyle(
      { hetflag: false, elem: ['N', 'O', 'S'], not: { atom: ['N', 'O', 'OXT'] } },
      { stick: { radius: 0.16 } }
    );
    // Sidechain polar hydrogens: H atoms bonded to sidechain N/O/S
    viewer.addStyle(
      {
        hetflag: false,
        elem: 'H',
        within: {
          distance: 1.5,
          sel: { elem: ['N', 'O', 'S'], not: { atom: ['N', 'O', 'OXT'] } }
        }
      },
      { stick: { radius: 0.16 } }
    );

    // Ligand as white sticks. Prefer an SDF model (explicit bonds, so hydrogens
    // render); fall back to the PDB HETATM group (heavy atoms only) if absent.
    const ligandStyle = { stick: { colorscheme: 'magentaCarbon', radius: 0.18 } };
    let ligModel = null;
    if (el.dataset.sdf) {
      try {
        const sdfRes = await fetch(el.dataset.sdf);
        if (sdfRes.ok) {
          ligModel = viewer.addModel(await sdfRes.text(), 'sdf');
          ligModel.setStyle({}, ligandStyle);
        }
      } catch (sdfErr) {
        console.warn(`SDF ligand not loaded for ${el.dataset.sdf}:`, sdfErr);
      }
    }
    if (!ligModel) {
      viewer.setStyle({ resn: el.dataset.ligand }, ligandStyle);
    }

    drawLigandHBonds(viewer, protModel, ligModel, el.dataset.ligand);

    // Default camera: focus on the ligand, then pull back to reveal the pocket
    const ligSel = ligModel ? { model: ligModel } : { resn: el.dataset.ligand };
    viewer.zoomTo(ligSel);
    // Optional per-viewer orientation (e.g. data-rotate-y="180")
    ['x', 'y', 'z'].forEach(axis => {
      const deg = parseFloat(el.dataset['rotate' + axis.toUpperCase()]);
      if (!Number.isNaN(deg)) viewer.rotate(deg, axis);
    });
    viewer.render();
    viewer.zoom(0.55, 1000);
  } catch (err) {
    el.textContent = 'Unable to load structure. Serve the site over HTTP to view.';
    el.classList.add('mol-viewer-error');
    console.error(`Failed to load ${el.dataset.pdb}:`, err);
  }
});