// Order matters: the shim must be in place before the workspace starts. Static imports also let Vite link the stylesheet in the page.
import './forge-shim';
import './main';
