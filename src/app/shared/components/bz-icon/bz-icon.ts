import { Component, input } from '@angular/core';

@Component({
  selector: 'app-bz-icon',
  standalone: true,
  templateUrl: './bz-icon.html',
  styleUrl: './bz-icon.scss',
})
export class BzIconComponent {
  readonly name = input<string>('info');
  readonly size = input<number>(18);
}
