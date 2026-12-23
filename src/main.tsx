import '@fontsource-variable/anybody/standard.css';
import '@fontsource/alegreya-sans/400.css';
import '@fontsource/alegreya-sans/500.css';
import '@fontsource/alegreya-sans/700.css';
import './style.css';
import { render } from 'preact';
import { App, beginOpening } from './ui/App';
import { boot } from './ui/store';

const fresh = boot();
render(<App />, document.getElementById('app')!);
if (fresh) beginOpening();
