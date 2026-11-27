import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient, withXhr } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { Socket } from 'ngx-socket-io';
import { PlaylistBoxComponent } from './playlist-box.component';

describe('PlaylistBoxComponent', () => {
  let component: PlaylistBoxComponent;
  let fixture: ComponentFixture<PlaylistBoxComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PlaylistBoxComponent],
      providers: [
        provideHttpClient(withXhr()),
        provideHttpClientTesting(),
        { provide: Socket, useValue: { on: () => undefined } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(PlaylistBoxComponent);
    component = fixture.componentInstance;
    component.playlist = {
      id: 1,
      name: 'My playlist',
      spotifyUrl: 'https://open.spotify.com/playlist/abc',
      active: false,
      createdAt: 0,
      collapsed: false,
    };
    fixture.detectChanges();
  });

  it('shows the warning of a playlist that may be incomplete', () => {
    component.playlist = {
      ...component.playlist,
      warning: 'Seulement les 100 premiers morceaux',
    };
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'Seulement les 100 premiers morceaux',
    );
  });

  it('should create', () => {
    expect(component).toBeTruthy();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'My playlist',
    );
  });
});
