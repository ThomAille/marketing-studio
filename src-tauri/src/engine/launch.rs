//! Juste après une validation ou un changement de moment (moment.rs) : le contenu part tout de suite s'il le
//! doit, sans attendre le passage du matin. Une vidéo est montée, puis programmée si sa date est proche ; ce
//! qui est dû maintenant s'envoie ou va sur le téléphone. En stock, la vidéo est seulement montée, prête à partir.

use anyhow::{bail, Result};
use chrono::{Duration, Utc};

use super::due;
use super::journal::Logger;
use super::locale;
use super::moment::Set;
use super::pipeline::{self, RunLock};
use super::plan::{build_plan, PlanStatus};
use super::publish::Publishers;
use super::state;
use super::unlinked;
use super::workspace::Workspace;

/// Un passage en cours (une publication, un montage) se termine d'abord.
const WAIT: std::time::Duration = std::time::Duration::from_secs(30 * 60);

pub async fn run(ws: &Workspace, project: &str, set: &Set, log: &mut Logger) -> Result<()> {
    if !set.validated {
        return Ok(());
    }
    let soon = Utc::now() + Duration::hours(3);
    // Un post pour plus tard attend son heure : rien à préparer.
    if set.post_id.is_none() && set.at.is_none_or(|t| t > soon) {
        return Ok(());
    }
    let _lock = RunLock::acquire(ws, WAIT).await?;
    let errors = log.error_count();
    let ctx = pipeline::load_ctx(ws)?;
    let mut pubs = Publishers::new(ws)?;
    let can_publish = pubs.any() || unlinked::possible(&ctx.studio, &ctx.games);
    if let Some(post_id) = &set.post_id {
        if ctx.find(project, post_id).is_none() {
            bail!("La vidéo ne passe pas la vérification du calendrier : ouvre-la pour voir ce qui bloque");
        }
        if !can_publish && set.at.is_some() {
            bail!("Aucun compte n'est relié pour cette vidéo : relie-en un (page Réseaux), ou envoie-la sur ton téléphone");
        }
        let now = Utc::now();
        let horizon = now + Duration::days(ctx.studio.schedule_ahead_days.max(1));
        let plan = build_plan(ctx.tz, &ctx.games, &state::load(ws)?, now, horizon)?;
        let mine = |i: &super::plan::PlannedItem| i.status == PlanStatus::Planned && i.post_id == *post_id && locale::belongs(&i.unit, project);
        let due: Vec<_> = plan.items.into_iter().filter(mine).collect();
        let manifests = pipeline::sync_assets(ws, &ctx, log);
        pipeline::send_planned(&mut pubs, &ctx, &manifests, &due, &[state::key(project, post_id)], can_publish, log).await?;
    }
    if set.at.is_some_and(|t| t <= soon) {
        due::send(&mut pubs, &ctx, false, log).await?;
    }
    if log.error_count() > errors {
        bail!("{}", log.last_error().unwrap_or("Le lancement a échoué"));
    }
    Ok(())
}
