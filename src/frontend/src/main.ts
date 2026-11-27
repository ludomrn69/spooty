import { isDevMode } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { AppComponent } from './app/app.component';

bootstrapApplication(AppComponent, appConfig)
  .catch((err) => console.error(err));

// Store inspector (Redux DevTools extension): development only, loaded on demand
if (isDevMode()) {
  import('@ngneat/elf-devtools').then(({ devTools }) => devTools());
}
