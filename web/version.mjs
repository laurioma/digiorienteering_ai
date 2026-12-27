// GitHub sets the commit when it publishes. Local builds stay the same for every commit,
// because Fieldwork.html is kept in the repository.
export function showVersion(place){
  const [commit,date]=VERSION.split(' ');
  if(!date){place.textContent='Version: local build';return}
  const link=document.createElement('a');
  link.href='https://github.com/laurioma/digiorienteering_ai/commit/'+commit;
  link.target='_blank';link.rel='noopener';link.textContent=commit.slice(0,7);
  place.replaceChildren('Version ',link,' · '+date);
}
