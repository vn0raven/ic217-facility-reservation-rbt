//=============
// IMPORTS
//=============

import type { ScheduleKey } from "./structures/red-black-tree.ts";


//=============
// NODE INTERFACE
//=============

interface NodeView {
  key: ScheduleKey;
  color: "red" | "black";
  left: NodeView | null;
  right: NodeView | null;
}


//=============
// TREE PLAYBACK INTERFACE
//=============

export interface TreePlayback {
  valid: boolean;
  frames: { operation: string; root: NodeView | null }[];
}


//=============
// DATE AND TIME FORMAT
//=============

const date = new Intl.DateTimeFormat("en-PH", {
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Manila",
});


//=============
// TREE VISUALIZATION
//=============

function drawing(root: NodeView): SVGSVGElement {
  const namespace = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(namespace, "svg");
  const edges = document.createElementNS(namespace, "g");
  const nodes = document.createElementNS(namespace, "g");

  let column = 0;
  let deepest = 0;


  //=============
  // RECURSIVE TREE TRAVERSAL
  //=============

  function visit(node: NodeView, depth: number) {
    const left = node.left ? visit(node.left, depth + 1) : null;

    const x = 83 + column++ * 156;
    const y = 38 + depth * 84;

    const right = node.right ? visit(node.right, depth + 1) : null;

    deepest = Math.max(deepest, depth);


    //=============
    // PARENT AND CHILD CONNECTIONS
    //=============

    for (const child of [left, right]) {
      if (!child) continue;

      const edge = document.createElementNS(namespace, "line");

      for (const [key, coordinate] of Object.entries({
        x1: x,
        y1: y,
        x2: child.x,
        y2: child.y
      })) {
        edge.setAttribute(key, String(coordinate));
      }

      edges.append(edge);
    }


    //=============
    // NODE GROUP AND COLOR
    //=============

    const group = document.createElementNS(namespace, "g");

    group.setAttribute("transform", `translate(${x}, ${y})`);
    group.setAttribute("class", `tree-node ${node.color}`);
    group.setAttribute("tabindex", "0");
    group.setAttribute("role", "img");


    //=============
    // NODE DESCRIPTION AND ACCESSIBILITY
    //=============

    const stamp = date.format(node.key.start);
    const description = `${node.color} node · ${stamp} · ID ${node.key.id}`;

    group.setAttribute("aria-label", description);

    const title = document.createElementNS(namespace, "title");

    title.textContent = description;


    //=============
    // NODE SHAPE AND DIMENSIONS
    //=============

    const box = document.createElementNS(namespace, "rect");

    for (const [key, value] of Object.entries({
      x: -70,
      y: -24,
      width: 140,
      height: 48,
      rx: 9
    })) {
      box.setAttribute(key, String(value));
    }


    //=============
    // NODE DATE AND BOOKING ID LABELS
    //=============

    const label = document.createElementNS(namespace, "text");

    label.setAttribute("y", "-3");
    label.textContent = stamp;

    const id = document.createElementNS(namespace, "text");

    id.setAttribute("y", "14");
    id.textContent = node.key.id.slice(0, 8);


    //=============
    // NODE ASSEMBLY
    //=============

    group.append(title, box, label, id);
    nodes.append(group);

    return { x, y };
  }


  //=============
  // SVG CANVAS CONFIGURATION
  //=============

  visit(root, 0);

  svg.setAttribute("width", String(Math.max(180, column * 156 + 10)));
  svg.setAttribute("height", String(76 + deepest * 84));
  svg.setAttribute("role", "group");
  svg.setAttribute("aria-label", "Tree diagram, with earlier keys to the left");

  svg.append(edges, nodes);

  return svg;
}


//=============
// TREE PLAYBACK RENDERING
//=============

export function renderTree(
  panel: HTMLElement,
  playback: TreePlayback,
  selected: number,
  onChange: (index: number) => void
): void {

  //=============
  // PLAYBACK STATE
  //=============

  const frames = playback.frames;

  let index = Math.min(selected || frames.length, frames.length) - 1;


  //=============
  // VISUALIZER USER INTERFACE
  //=============

  panel.innerHTML = `<div class="toolbar tree-controls">
      <p data-step aria-live="polite"></p>
      <div class="actions">
        <button type="button" class="secondary" data-prev>Previous step</button>
        <button type="button" class="secondary" data-next>Next step</button>
        <button type="button" class="secondary" data-current>Current tree</button>
      </div>
    </div>
    <p class="tree-note"></p>
    <div class="tree-scroll" tabindex="0" role="region" aria-label="Scrollable tree diagram"></div>`;


  //=============
  // PLAYBACK DOM ELEMENTS
  //=============

  const previous = panel.querySelector<HTMLButtonElement>("[data-prev]")!;
  const next = panel.querySelector<HTMLButtonElement>("[data-next]")!;
  const current = panel.querySelector<HTMLButtonElement>("[data-current]")!;
  const canvas = panel.querySelector<HTMLDivElement>(".tree-scroll")!;


  //=============
  // DISPLAY CURRENT PLAYBACK FRAME
  //=============

  function show(): void {
    const frame = frames[index];


    //=============
    // OPERATION AND STEP INDICATOR
    //=============

    panel.querySelector("[data-step]")!.textContent =
      `${frame.operation} · Step ${index + 1} of ${frames.length}`;


    //=============
    // RED-BLACK TREE INVARIANT STATUS
    //=============

    panel.querySelector(".tree-note")!.textContent = index === frames.length - 1
      ? (playback.valid
        ? "Current tree passes all Red-Black Tree invariants."
        : "Current tree failed invariant verification.")
      : "Intermediate algorithm state. Balancing may still be in progress.";


    //=============
    // PLAYBACK BUTTON STATES
    //=============

    previous.disabled = index === 0;
    next.disabled = current.disabled = index === frames.length - 1;


    //=============
    // TREE CANVAS UPDATE
    //=============

    canvas.replaceChildren();

    if (frame.root) {
      canvas.append(drawing(frame.root));
    } else {
      canvas.textContent = "The tree has no scheduled entries at this step.";
    }

    onChange(index + 1);
  }


  //=============
  // PREVIOUS STEP EVENT LISTENER
  //=============

  previous.addEventListener("click", () => {
    index--;
    show();
  });


  //=============
  // NEXT STEP EVENT LISTENER
  //=============

  next.addEventListener("click", () => {
    index++;
    show();
  });


  //=============
  // CURRENT TREE EVENT LISTENER
  //=============

  current.addEventListener("click", () => {
    index = frames.length - 1;
    show();
  });


  //=============
  // INITIALIZE TREE DISPLAY
  //=============

  show();
}