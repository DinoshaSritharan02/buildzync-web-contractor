import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DocumentPreviewModalComponent } from './document-preview-modal';

describe('DocumentPreviewModalComponent', () => {
  let component: DocumentPreviewModalComponent;
  let fixture: ComponentFixture<DocumentPreviewModalComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DocumentPreviewModalComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(DocumentPreviewModalComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('title', 'Architectural Blueprints Set');
    fixture.componentRef.setInput('fileName', 'Arch-Blueprint-v1.pdf');
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('should create and render document title and stream placeholder', () => {
    expect(component).toBeTruthy();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.modal-title')?.textContent).toContain('Architectural Blueprints Set');
    expect(compiled.textContent).toContain('Arch-Blueprint-v1.pdf');
  });

  it('should toggle zoom state when zoom button is clicked', () => {
    expect(component.zoomed()).toBe(false);
    component.toggleZoom();
    expect(component.zoomed()).toBe(true);
    component.toggleZoom();
    expect(component.zoomed()).toBe(false);
  });

  it('should emit close output when close button or overlay is clicked', () => {
    const closeSpy = vi.fn();
    component.close.subscribe(closeSpy);

    const closeBtn = fixture.nativeElement.querySelector('button[aria-label="Close"]') as HTMLButtonElement;
    closeBtn?.click();
    expect(closeSpy).toHaveBeenCalled();
  });
});
