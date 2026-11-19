import { Component, input } from '@angular/core';

@Component({
  selector: 'app-dual-progress-bar',
  standalone: true,
  templateUrl: './dual-progress-bar.html',
  styleUrl: './dual-progress-bar.scss',
})
export class DualProgressBarComponent {
  readonly reported = input<number>(0);
  readonly accepted = input<number>(0);
  readonly dark = input<boolean>(false);
  readonly sideBySide = input<boolean>(false);
}
