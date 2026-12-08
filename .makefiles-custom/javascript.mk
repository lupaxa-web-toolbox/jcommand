# Generated bundles and installed packages are not plugin source.
JAVASCRIPT_FILES := $(shell find . \
	\( -path './.makefiles/*' -o -path './.git/*' -o -path './node_modules/*' \) -prune -o \
	\( -name '*.js' -o -name '*.mjs' -o -name '*.cjs' \) ! -name '*.min.js' -type f -print 2>/dev/null | sort)
