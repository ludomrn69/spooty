import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient, withXhr } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { Socket } from 'ngx-socket-io';
import { UsbDialogComponent } from './usb-dialog.component';
import { UsbService } from '../../services/usb.service';

describe('UsbDialogComponent', () => {
  let fixture: ComponentFixture<UsbDialogComponent>;
  let http: HttpTestingController;
  let usbService: UsbService;
  let handlers: Record<string, (data: any) => void>;

  const text = () => (fixture.nativeElement as HTMLElement).textContent ?? '';
  const playlist = {
    id: 4,
    name: 'Philippe Katerine - Robots Après Tout',
    spotifyUrl: '',
    active: false,
    createdAt: 0,
  };
  const fat32 = {
    path: '/Volumes/CLE',
    name: 'CLE',
    filesystem: 'msdos',
    filesystemName: 'MS-DOS (FAT32)',
    freeBytes: 8 * 1024 ** 3,
    carFriendly: true,
  };

  beforeEach(async () => {
    handlers = {};
    await TestBed.configureTestingModule({
      imports: [UsbDialogComponent],
      providers: [
        provideHttpClient(withXhr()),
        provideHttpClientTesting(),
        {
          provide: Socket,
          useValue: {
            on: (event: string, cb: (data: any) => void) =>
              (handlers[event] = cb),
          },
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(UsbDialogComponent);
    http = TestBed.inject(HttpTestingController);
    usbService = TestBed.inject(UsbService);
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  it('stays hidden until a playlist is chosen', () => {
    expect(fixture.nativeElement.querySelector('.modal')).toBeNull();
  });

  it('lists the keys, warns about non FAT32 ones, copies and shows the progress', () => {
    usbService.openDialog(playlist);
    fixture.detectChanges();
    http.expectOne('/api/usb/volumes').flush({
      supported: true,
      volumes: [fat32],
    });
    fixture.detectChanges();

    expect(text()).toContain('CLE');
    expect(text()).toContain('8,0 Go libres');
    expect(text()).not.toContain('Pas en FAT32');

    // The only key is selected automatically
    (
      fixture.nativeElement.querySelector(
        '.button.is-primary',
      ) as HTMLButtonElement
    ).click();
    const request = http.expectOne('/api/playlist/4/copy-to-usb');
    expect(request.request.body).toEqual({ volume: '/Volumes/CLE' });
    request.flush(null, { status: 202, statusText: 'Accepted' });

    handlers['usbCopyProgress']({
      playlistId: 4,
      copiedFiles: 7,
      totalFiles: 14,
      copiedBytes: 50,
      totalBytes: 100,
    });
    fixture.detectChanges();
    expect(text()).toContain('Copie en cours : 7 / 14');

    handlers['usbCopyDone']({
      playlistId: 4,
      copiedFiles: 14,
      skippedFiles: 0,
      destination: '/Volumes/CLE/x',
    });
    fixture.detectChanges();
    expect(text()).toContain('Copie terminée : 14 morceau(x) copié(s).');
    expect(text()).toContain('Éjecter la clé');
  });

  it('warns when the key is not in FAT32', () => {
    usbService.openDialog(playlist);
    fixture.detectChanges();
    http.expectOne('/api/usb/volumes').flush({
      supported: true,
      volumes: [
        {
          ...fat32,
          filesystem: 'apfs',
          filesystemName: 'APFS',
          carFriendly: false,
        },
      ],
    });
    fixture.detectChanges();
    expect(text()).toContain('Pas en FAT32');
  });

  it('explains what to do when no key is plugged in', () => {
    usbService.openDialog(playlist);
    fixture.detectChanges();
    http.expectOne('/api/usb/volumes').flush({ supported: true, volumes: [] });
    fixture.detectChanges();
    expect(text()).toContain('Aucune clé USB trouvée');
  });
});
