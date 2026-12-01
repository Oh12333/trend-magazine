.PHONY: daily collect build serve clean

daily: collect build

collect:
	python3 scripts/collect_trends.py

build:
	python3 scripts/build_site.py

serve:
	python3 -m http.server 8000 --directory site

clean:
	rm -rf site .cache
