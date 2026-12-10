import { ComponentRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ImageUploadDropzoneComponent } from './image-upload-dropzone';

describe('ImageUploadDropzoneComponent', () => {
  let component: ImageUploadDropzoneComponent;
  let fixture: ComponentFixture<ImageUploadDropzoneComponent>;
  let componentRef: ComponentRef<ImageUploadDropzoneComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ImageUploadDropzoneComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(ImageUploadDropzoneComponent);
    component = fixture.componentInstance;
    componentRef = fixture.componentRef;
    fixture.detectChanges();
  });

  it('should create the component', () => {
    expect(component).toBeTruthy();
  });

  it('should render label and dropzone elements', () => {
    componentRef.setInput('label', 'Site Muster Photo');
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.bz-dropzone-label')?.textContent).toContain('Site Muster Photo');
    expect(compiled.querySelector('.bz-dropzone-box')).toBeTruthy();
  });

  it('should handle dragover and dragleave state', () => {
    const preventDefault = vi.fn();
    const mockEvent = {
      preventDefault,
    } as unknown as DragEvent;

    component.onDragOver(mockEvent);
    expect(preventDefault).toHaveBeenCalled();
    expect(component.dragging()).toBe(true);

    component.onDragLeave();
    expect(component.dragging()).toBe(false);
  });

  it('should reject invalid MIME types', () => {
    let emittedError = '';
    component.uploadError.subscribe((err) => (emittedError = err));

    const invalidFile = new File(['dummy content'], 'report.pdf', { type: 'application/pdf' });
    const event = {
      target: {
        files: [invalidFile],
        value: '',
      },
    } as unknown as Event;

    component.onFilesSelected(event);

    expect(component.errorMessage()).toContain('Invalid file format');
    expect(emittedError).toContain('Invalid file format');
  });

  it('should reject files exceeding maxSizeMb limit', () => {
    componentRef.setInput('maxSizeMb', 5);
    fixture.detectChanges();

    let emittedError = '';
    component.uploadError.subscribe((err) => (emittedError = err));

    // Create a 6MB dummy file
    const largeBlob = new Uint8Array(6 * 1024 * 1024);
    const largeFile = new File([largeBlob], 'huge.jpg', { type: 'image/jpeg' });
    const event = {
      target: {
        files: [largeFile],
        value: '',
      },
    } as unknown as Event;

    component.onFilesSelected(event);

    expect(component.errorMessage()).toContain('exceeds maximum permitted size');
    expect(emittedError).toContain('exceeds maximum permitted size');
  });

  it('should reject files when maxPhotos count is exceeded', () => {
    componentRef.setInput('multiple', true);
    componentRef.setInput('maxPhotos', 2);
    componentRef.setInput('photos', ['data:image/jpeg;base64,aaa', 'data:image/jpeg;base64,bbb']);
    fixture.detectChanges();

    let emittedError = '';
    component.uploadError.subscribe((err) => (emittedError = err));

    const validFile = new File(['ok'], 'third.jpg', { type: 'image/jpeg' });
    const event = {
      target: {
        files: [validFile],
        value: '',
      },
    } as unknown as Event;

    component.onFilesSelected(event);

    expect(component.errorMessage()).toContain('Cannot upload more than 2 photos');
    expect(emittedError).toContain('Cannot upload more than 2 photos');
  });

  it('should remove photo and emit updated list', () => {
    componentRef.setInput('photos', ['data:image/jpeg;base64,1', 'data:image/jpeg;base64,2']);
    fixture.detectChanges();

    let emittedPhotos: string[] = [];
    component.photosChange.subscribe((photos) => (emittedPhotos = photos));

    component.removePhoto(0);

    expect(emittedPhotos.length).toBe(1);
    expect(emittedPhotos[0]).toBe('data:image/jpeg;base64,2');
  });

  it('should not allow file operations when disabled', () => {
    componentRef.setInput('disabled', true);
    fixture.detectChanges();

    const mockEvent = {
      preventDefault: vi.fn(),
    } as unknown as DragEvent;

    component.onDragOver(mockEvent);
    expect(component.dragging()).toBe(false);

    let emittedPhotos: string[] = [];
    component.photosChange.subscribe((photos) => (emittedPhotos = photos));

    component.removePhoto(0);
    expect(emittedPhotos.length).toBe(0);
  });
});
