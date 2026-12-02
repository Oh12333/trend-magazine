.PHONY: daily collect build test serve clean

daily: collect build

collect:
	python3 scripts/collect_trends.py

build:
	python3 scripts/build_site.py

test:
	python3 -m unittest discover -s tests -v

serve:
	python3 -m http.server 8000 --directory site

clean:
	rm -rf site .cache
