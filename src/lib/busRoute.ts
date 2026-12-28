import { createTimeline, onScroll, type Timeline } from 'animejs';

/*
 * The bus that drives down the Bus Driver page as it scrolls, seen from above. Each chapter is a stop. On wide
 * screens the road runs down the margin beside the chapters; on narrow ones it is a strip along the top, and the
 * view follows the bus along it.
 *
 * Positions are `along` the road and `across` it. `across` grows towards the kerb, on the driver's left, because
 * buses in Singapore keep left and open their doors on that side.
 */

interface Layout {
	isStrip: boolean;
	/** Size of the drawing across the road. */
	depth: number;
	/** The two positions the middle of the road swings between. */
	swing: [near: number, far: number];
	bendLength: number;
	roadWidth: number;
	scale: number;
}

interface Stop {
	name: string;
	/** Where the chapter's heading is, in pixels from the top of the page section. */
	reachedAt: number;
	along: number;
}

interface Bend {
	start: number;
	end: number;
	from: number;
	to: number;
}

const rail: Layout = { isStrip: false, depth: 112, swing: [32, 58], bendLength: 150, roadWidth: 50, scale: 1.4 };
const strip: Layout = { isStrip: true, depth: 72, swing: [21, 29], bendLength: 70, roadWidth: 42, scale: 1 };

const stripLeg = 250;
/** How far down the screen the bus keeps, as a share of its height. */
const eyeLine = 0.42;
const stopPixels = 240;
const rampPixels = 160;
const signalAhead = 90;
const shirts = ['#e8590c', '#1c7ed6', '#f2b705', '#d6336c', '#0ca678', '#7048e8', '#e03131', '#f2b705'];

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** Pull away gently, cruise, then brake gently. `ramp` is the share of the journey spent on each end. */
function drive(time: number, ramp: number): number {
	const speed = 1 / (1 - ramp);
	if (time < ramp) return (speed * time * time) / (2 * ramp);
	if (time > 1 - ramp) return 1 - (speed * (1 - time) ** 2) / (2 * ramp);
	return speed * (time - ramp / 2);
}

function bendsBetween(stops: Stop[], { swing, bendLength, isStrip }: Layout): Bend[] {
	const bends: Bend[] = [];
	let across = 1;
	for (let index = 1; index < stops.length; index += 1) {
		const from = stops[index - 1].along;
		const leg = stops[index].along - from;
		// Long chapters get more bends, so the road never runs straight for a whole screen.
		const count = isStrip ? 1 : Math.max(1, Math.floor(leg / 620));
		for (let bend = 1; bend <= count; bend += 1) {
			const middle = from + (leg * bend) / (count + 1);
			const length = Math.min(bendLength, leg / (count + 1));
			const next = across === 0 ? 1 : 0;
			bends.push({ start: middle - length / 2, end: middle + length / 2, from: swing[across], to: swing[next] });
			across = next;
		}
	}
	return bends;
}

function middleAt(along: number, bends: Bend[], first: number): number {
	let across = first;
	for (const bend of bends) {
		if (along <= bend.start) break;
		const time = clamp((along - bend.start) / (bend.end - bend.start), 0, 1);
		across = bend.from + (bend.to - bend.from) * time * time * (3 - 2 * time);
	}
	return across;
}

const busDrawing = `
	<g class="bus-body">
		<path class="bus-beam" d="M22 -6 L64 -15 L64 15 L22 6 Z" />
		<g class="bus-door"><path d="M10 -8 L18 -8 L20 -15 L8 -15 Z" /><path d="M-7 -8 L1 -8 L3 -15 L-9 -15 Z" /></g>
		<rect class="bus-mirror" x="19" y="-11.5" width="2.5" height="23" rx="1" />
		<rect class="bus-shell" x="-23" y="-8.5" width="46" height="17" rx="3" />
		<rect class="bus-roof" x="-19" y="-6" width="35" height="12" rx="2" />
		<rect class="bus-vent" x="-15" y="-3.5" width="9" height="7" rx="1" />
		<rect class="bus-vent" x="2" y="-3.5" width="7" height="7" rx="1" />
		<rect class="bus-glass" x="18" y="-6.5" width="3.5" height="13" rx="1.2" />
		<rect class="bus-rear" x="-24" y="-7.5" width="2.5" height="4" rx="0.8" />
		<rect class="bus-rear" x="-24" y="3.5" width="2.5" height="4" rx="0.8" />
		<g class="bus-signal" data-side="left"><circle cx="20" cy="-8.5" r="2.4" /><circle cx="-21" cy="-8.5" r="2.4" /></g>
		<g class="bus-signal" data-side="right"><circle cx="20" cy="8.5" r="2.4" /><circle cx="-21" cy="8.5" r="2.4" /></g>
	</g>`;

function draw(root: HTMLElement, area: HTMLElement, layout: Layout): Timeline {
	const top = area.getBoundingClientRect().top;
	const length = area.offsetHeight;
	const stops = Array.from(area.querySelectorAll<HTMLElement>('[data-bus-stop]')).map((element, index): Stop => {
		const box = element.getBoundingClientRect();
		const reachedAt = box.top - top + box.height / 2;
		return {
			name: element.dataset.busStop ?? '',
			reachedAt,
			along: layout.isStrip ? 110 + index * stripLeg : reachedAt,
		};
	});

	const { roadWidth } = layout;
	const start = layout.isStrip ? 20 : 40;
	const roadEnd = layout.isStrip ? stops[stops.length - 1].along + 1200 : length;
	const bends = bendsBetween(stops, layout);
	const first = layout.swing[1];
	const point = (along: number, across: number) =>
		layout.isStrip ? `${along} ${layout.depth - across}` : `${across} ${along}`;
	const turned = layout.isStrip ? 0 : 90;

	// Control points at thirds make the curve match `middleAt` exactly.
	const road = bends.reduce(
		(path, { start: from, end: to, from: before, to: after }) =>
			`${path} L${point(from, before)} C${point(from + (to - from) / 3, before)} ${point(to - (to - from) / 3, after)} ${point(to, after)}`,
		`M${point(layout.isStrip ? -400 : 0, first)}`,
	);
	const path = `${road} L${point(roadEnd, bends.at(-1)?.to ?? first)}`;

	const place = (along: number, across: number) => {
		const [x, y] = point(along, across).split(' ');
		return `translate(${x} ${y}) rotate(${turned})`;
	};
	const kerbAt = (along: number) => middleAt(along, bends, first) + roadWidth / 2;

	const trees = bends
		.map(({ end, to }, index) => {
			const along = end + (layout.isStrip ? 0 : 40);
			const across = to === layout.swing[0] || layout.isStrip ? to + roadWidth / 2 + 14 : to - roadWidth / 2 - 14;
			const size = layout.isStrip ? 0.6 : 1;
			return `<g class="route-tree" data-kind="${index % 2 === 0 ? 'pink' : 'green'}" transform="${place(along, across)} scale(${size})">
				<circle r="11" /><circle cx="-4" cy="-3" r="6" /><circle cx="4" cy="3" r="5" /></g>`;
		})
		.join('');

	const shelters = stops
		.map(({ along, name }, index) => {
			const label = layout.isStrip
				? `<text class="route-name" transform="translate(${along + 34} 13)">${name}</text>`
				: '';
			return `<g transform="${place(along, kerbAt(along) + 9)}">
				<rect class="route-shelter" x="-12" y="-5" width="36" height="9" rx="1.5" />
				<path class="route-shelter-ridge" d="M-12 -0.5 H24" /></g>
				<g class="route-rider" data-rider="${index}"><circle r="3.4" fill="${shirts[index % shirts.length]}" /><circle class="route-head" r="1.9" /></g>
				${label}`;
		})
		.join('');

	const width = layout.isStrip ? root.clientWidth : layout.depth;
	const height = layout.isStrip ? layout.depth : length;
	root.innerHTML = `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" focusable="false">
		<g data-view><path class="route-kerb" d="${path}" stroke-width="${roadWidth + 3}" /><path class="route-road" d="${path}" stroke-width="${roadWidth}" /><path class="route-line" d="${path}" />
		${trees}${shelters}<g data-bus>${busDrawing}</g></g></svg>`;

	const view = root.querySelector<SVGGElement>('[data-view]');
	const bus = root.querySelector<SVGGElement>('[data-bus]');
	const door = root.querySelector<SVGGElement>('.bus-door');
	const riders = Array.from(root.querySelectorAll<SVGGElement>('[data-rider]'));

	const now: Record<string, number> = { along: start, door: 0, braking: 0, rest: 0 };
	stops.forEach((_, index) => (now[`rider${index}`] = 0));

	const show = () => {
		const { along } = now;
		const reach = 14 * layout.scale;
		const across = middleAt(along, bends, first) + roadWidth / 4;
		const lean = middleAt(along + reach, bends, first) - middleAt(along - reach, bends, first);
		// Towards the kerb is the driver's left, which is anticlockwise on screen.
		const angle = (-Math.atan2(lean, reach * 2) * 180) / Math.PI;
		bus?.setAttribute('transform', `${place(along, across)} rotate(${angle}) scale(${layout.scale})`);
		bus?.toggleAttribute('data-braking', now.braking > 0.5);
		door?.setAttribute('opacity', String(now.door));

		const bend = bends.find(({ start: from, end: to }) => along > from - signalAhead && along < (from + to) / 2 + 20);
		if (bend) bus?.setAttribute('data-signal', bend.to > bend.from ? 'left' : 'right');
		else bus?.removeAttribute('data-signal');

		riders.forEach((rider, index) => {
			const boarded = now[`rider${index}`];
			const at = stops[index].along + 14 * layout.scale;
			const kerb = kerbAt(stops[index].along) + 2;
			rider.setAttribute('transform', `translate(${point(at, kerb - boarded * 14)})`);
			rider.setAttribute('opacity', String(boarded < 0.7 ? 1 : (1 - boarded) / 0.3));
		});

		if (layout.isStrip) view?.setAttribute('transform', `translate(${Math.min(0, width * 0.3 - along)} 0)`);
	};

	// One millisecond of the timeline is one pixel of scrolling.
	const timeline = createTimeline({
		defaults: { ease: 'linear' },
		autoplay: onScroll({
			target: area,
			enter: { container: `${eyeLine * 100}%`, target: 'top' },
			leave: { container: `${eyeLine * 100}%`, target: 'bottom' },
			sync: 0.7,
		}),
		onUpdate: show,
	});

	let leftAt = 0;
	stops.forEach((stop, index) => {
		const before = index === 0 ? 0 : stops[index - 1].reachedAt;
		const wait = Math.min(stopPixels, (stop.reachedAt - before) * 0.4);
		const arrives = Math.max(leftAt + 1, stop.reachedAt - wait / 2);
		const isLast = index === stops.length - 1;
		const journey = arrives - leftAt;
		const ramp = Math.min(0.2, rampPixels / journey);

		timeline.add(now, { along: stop.along, duration: journey, ease: (time: number) => drive(time, ramp) }, leftAt);
		timeline.add(now, { braking: 1, duration: 1 }, arrives - journey * ramp);
		timeline.add(now, { door: 1, duration: wait * 0.2, ease: 'out(2)' }, arrives);
		timeline.add(now, { [`rider${index}`]: 1, duration: wait * 0.45, ease: 'inOut(2)' }, arrives + wait * 0.25);
		leftAt = arrives + wait;
		if (isLast) return;
		timeline.add(now, { door: 0, duration: wait * 0.2, ease: 'in(2)' }, leftAt - wait * 0.2);
		timeline.add(now, { braking: 0, duration: 1 }, leftAt - 1);
	});
	if (length > leftAt) timeline.add(now, { rest: 1, duration: length - leftAt }, leftAt);

	show();
	return timeline;
}

export function startBusRoute(root: HTMLElement, area: HTMLElement): () => void {
	const wide = window.matchMedia('(min-width: 80rem)');
	let timeline: Timeline | undefined;
	let size = '';
	let waiting: number | undefined;

	const redraw = () => {
		const next = `${area.offsetWidth}x${area.offsetHeight}:${wide.matches}`;
		if (next === size) return;
		size = next;
		timeline?.revert();
		timeline = draw(root, area, wide.matches ? rail : strip);
	};
	const observer = new ResizeObserver(() => {
		window.clearTimeout(waiting);
		waiting = window.setTimeout(redraw, 120);
	});

	redraw();
	observer.observe(area);
	return () => {
		observer.disconnect();
		window.clearTimeout(waiting);
		timeline?.revert();
		root.replaceChildren();
	};
}
