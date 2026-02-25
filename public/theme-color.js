(() => {
	const lightThemeColor = "hsl(0 0% 100%)";
	const darkThemeColor = "hsl(240deg 10% 3.92%)";
	const html = document.documentElement;
	let meta = document.querySelector('meta[name="theme-color"]');

	if (!meta) {
		meta = document.createElement("meta");
		meta.setAttribute("name", "theme-color");
		document.head.appendChild(meta);
	}

	function updateThemeColor() {
		const isDark = html.classList.contains("dark");
		meta.setAttribute("content", isDark ? darkThemeColor : lightThemeColor);
	}

	const observer = new MutationObserver(updateThemeColor);
	observer.observe(html, { attributes: true, attributeFilter: ["class"] });
	updateThemeColor();
})();
