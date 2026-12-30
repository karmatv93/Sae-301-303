import { Component, OnInit, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { DecimalPipe } from '@angular/common';
import Chart from 'chart.js/auto';

const API = 'http://localhost/sae-gares/back';

@Component({
  selector: 'app-root',
  imports: [FormsModule, DecimalPipe],
  templateUrl: './app.html',
})
export class App implements OnInit {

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
  toutVoir = false;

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

  retourHaut() {
    this.page.set('accueil');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  ngOnInit() {
    document.title = 'Garavou';
    this.lire('region.php', (d) => this.regions.set(d));
    this.lire('departement.php', (d) => this.departements.set(d));
    this.lire('annee.php', (d) => {
      this.annees.set(d);
      this.annee = d[d.length - 1];
      this.charger();
    });
  }

  departementsVisibles() {
    const liste = [];
    for (const d of this.departements()) {
      if (this.region === '' || d.code_region === this.region) {
        liste.push(d);
      }
    }
    return liste;
  }

  zone() {
    for (const d of this.departements()) {
      if (d.code === this.departement) return d.nom;
    }
    for (const r of this.regions()) {
      if (r.code === this.region) return r.nom;
    }
    return 'France';
  }

  additionner(liste: any[]) {
    let somme = 0;
    for (const g of liste) {
      somme = somme + Number(g.voyageurs);
    }
    return somme;
  }

  moyenne() {
    if (this.gares().length === 0) return 0;
    return this.total() / this.gares().length;
  }

  part(voyageurs: number) {
    if (this.total() === 0) return 0;
    return (Number(voyageurs) / this.total()) * 100;
  }

  partTop() {
    return this.part(this.additionner(this.gares().slice(0, 10)));
  }

  bilan(gare: any) {
    const debut = gare.frequentation[0];
    const fin = gare.frequentation[gare.frequentation.length - 1];
    let evolution = null;
    if (debut && Number(debut.voyageurs) > 0) {
      evolution = (Number(fin.voyageurs) / Number(debut.voyageurs) - 1) * 100;
    }
    return { debut: debut?.annee, fin: fin?.annee, voyageurs: fin?.voyageurs, evolution: evolution };
  }

  charger() {
    const url = `classement.php?annee=${this.annee}&region=${this.region}&departement=${this.departement}`;
    this.lire(url, (d) => {
      this.gares.set(d);
      this.total.set(this.additionner(d));
      this.dessinerTop();
    });
  }

  dessinerTop() {
    const noms = [];
    const nombres = [];
    for (const g of this.gares().slice(0, 10)) {
      noms.push(g.nom);
      nombres.push(Number(g.voyageurs));
    }
    this.graphiqueTop?.destroy();
    this.graphiqueTop = new Chart('top', {
      type: 'bar',
      data: {
        labels: noms,
        datasets: [{ label: 'Voyageurs', data: nombres, backgroundColor: '#2f4bdb' }],
      },
      options: {
        indexAxis: 'y',
        maintainAspectRatio: false,
        scales: {
          x: {
            ticks: {
              maxTicksLimit: 6,
              maxRotation: 0,
              callback: (valeur) => Number(valeur).toLocaleString('fr-FR', { notation: 'compact' }),
            },
          },
        },
      },
    });
  }

  nombreAffiche() {
    if (this.toutVoir) return this.gares().length;
    return 10;
  }

  chercher() {
    if (this.recherche.length < 2) {
      this.resultats.set([]);
      return;
    }
    this.lire(`gare.php?q=${encodeURIComponent(this.recherche)}`, (d) => this.resultats.set(d));
  }

  dejaChoisie(id: number) {
    for (const g of this.choisies()) {
      if (g.id === id) return true;
    }
    return false;
  }

  choisir(gare: any) {
    if (this.dejaChoisie(gare.id)) return;
    if (this.choisies().length === 4) {
      this.message.set('4 gares maximum : videz la comparaison.');
      return;
    }
    this.lire(`frequentation.php?gare=${gare.id}`, (d) => {
      if (this.dejaChoisie(gare.id) || this.choisies().length === 4) return;
      const nouvelle = { id: gare.id, nom: gare.nom, frequentation: d };
      this.choisies.set([...this.choisies(), nouvelle]);
      this.dessinerCourbe();
    });
  }

  retirer(id: number) {
    const reste = [];
    for (const g of this.choisies()) {
      if (g.id !== id) reste.push(g);
    }
    this.choisies.set(reste);
    this.message.set('');
    this.dessinerCourbe();
  }

  vider() {
    this.choisies.set([]);
    this.dessinerCourbe();
  }

  dessinerCourbe() {
    const couleurs = ['#2f4bdb', '#f4436c', '#2a9d5c', '#e09f00'];
    const courbes = [];
    for (const gare of this.choisies()) {
      const valeurs = [];
      for (const annee of this.annees()) {
        let valeur = null;
        for (const f of gare.frequentation) {
          if (Number(f.annee) === Number(annee)) valeur = f.voyageurs;
        }
        valeurs.push(valeur);
      }
      courbes.push({ label: gare.nom, data: valeurs, borderColor: couleurs[courbes.length] });
    }
    this.graphiqueCourbe?.destroy();
    this.graphiqueCourbe = new Chart('courbe', {
      type: 'line',
      data: { labels: this.annees(), datasets: courbes },
      options: { maintainAspectRatio: false },
    });
  }
}
