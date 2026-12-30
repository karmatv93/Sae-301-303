import { Component, ElementRef, OnInit, ViewChild, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { DecimalPipe } from '@angular/common';
import Chart from 'chart.js/auto';
import * as L from 'leaflet';

const API = 'http://localhost/sae-gares/back';

@Component({
  selector: 'app-root',
  imports: [FormsModule, DecimalPipe],
  templateUrl: './app.html',
})
export class App implements OnInit {
  @ViewChild('carte', { static: true }) zoneCarte!: ElementRef<HTMLDivElement>;
  @ViewChild('top', { static: true }) zoneTop!: ElementRef<HTMLCanvasElement>;
  @ViewChild('courbe', { static: true }) zoneCourbe!: ElementRef<HTMLCanvasElement>;

  http = inject(HttpClient);
  page = signal('accueil');
  annees = signal<number[]>([]);
  regions = signal<any[]>([]);
  departements = signal<any[]>([]);
  gares = signal<any[]>([]);
  resultats = signal<any[]>([]);
  choisies = signal<any[]>([]);
  total = signal(0);
  message = signal('');

  annee = 0;
  region = '';
  departement = '';
  recherche = '';

  carte!: L.Map;
  points = L.layerGroup();
  graphiqueTop?: Chart;
  graphiqueCourbe?: Chart;

  lire(url: string, suite: (data: any) => void) {
    this.http.get<any>(`${API}/${url}`).subscribe({
      next: (reponse) => {
        this.message.set('');
        suite(reponse.data);
      },
      error: (e) => this.message.set(e.error?.erreur?.message ?? 'Le serveur ne répond pas.'),
    });
  }

  ngOnInit() {
    this.carte = L.map(this.zoneCarte.nativeElement, { preferCanvas: true }).setView([46.6, 2.4], 6);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '© OpenStreetMap',
    }).addTo(this.carte);
    this.points.addTo(this.carte);
    this.lire('region.php', (d) => this.regions.set(d));
    this.lire('departement.php', (d) => this.departements.set(d));
    this.lire('annee.php', (d) => {
      this.annees.set(d);
      this.annee = d[d.length - 1];
      this.charger();
    });
  }

  departementsVisibles() {
    return this.departements().filter((d) => !this.region || d.code_region === this.region);
  }

  charger() {
    const url = `classement.php?annee=${this.annee}&region=${this.region}&departement=${this.departement}`;
    this.lire(url, (d) => {
      this.gares.set(d);
      this.total.set(d.reduce((somme: number, g: any) => somme + Number(g.voyageurs), 0));
      this.dessinerCarte();
      this.dessinerTop();
    });
  }

  dessinerCarte() {
    this.points.clearLayers();
    for (const g of this.gares()) {
      if (g.latitude === null || g.longitude === null) continue;
      const nom = document.createElement('span');
      nom.textContent = g.nom;
      L.circleMarker([Number(g.latitude), Number(g.longitude)], { radius: 4, color: '#0f4c43' })
        .bindTooltip(nom)
        .on('click', () => this.choisir(g))
        .addTo(this.points);
    }
  }

  dessinerTop() {
    const dix = this.gares().slice(0, 10);
    this.graphiqueTop?.destroy();
    this.graphiqueTop = new Chart(this.zoneTop.nativeElement, {
      type: 'bar',
      data: {
        labels: dix.map((g) => g.nom),
        datasets: [{ label: 'Voyageurs', data: dix.map((g) => Number(g.voyageurs)), backgroundColor: '#0f4c43' }],
      },
      options: { indexAxis: 'y' },
    });
  }

  chercher() {
    if (this.recherche.length < 2) {
      this.resultats.set([]);
      return;
    }
    this.lire(`gare.php?q=${encodeURIComponent(this.recherche)}`, (d) => this.resultats.set(d));
  }

  choisir(gare: any) {
    if (this.choisies().some((g) => g.id === gare.id)) return;
    if (this.choisies().length === 4) {
      this.message.set('4 gares maximum : videz la comparaison.');
      return;
    }
    this.lire(`frequentation.php?gare=${gare.id}`, (d) => {
      if (this.choisies().some((g) => g.id === gare.id) || this.choisies().length === 4) return;
      this.choisies.update((liste) => [...liste, { id: gare.id, nom: gare.nom, frequentation: d }]);
      this.dessinerCourbe();
    });
  }

  vider() {
    this.choisies.set([]);
    this.dessinerCourbe();
  }

  dessinerCourbe() {
    const couleurs = ['#0f4c43', '#d1495b', '#2a9d5c', '#e09f00'];
    this.graphiqueCourbe?.destroy();
    this.graphiqueCourbe = new Chart(this.zoneCourbe.nativeElement, {
      type: 'line',
      data: {
        labels: this.annees(),
        datasets: this.choisies().map((g, i) => ({
          label: g.nom,
          borderColor: couleurs[i],
          data: this.annees().map((a) => g.frequentation.find((f: any) => Number(f.annee) === Number(a))?.voyageurs ?? null),
        })),
      },
    });
  }
}
