import {handlePortfolioQuery} from './explore/service.mjs';

export default {
  fetch(request,env,ctx){
    if(new URL(request.url).pathname==='/api/portfolio')return handlePortfolioQuery(request,env,ctx);
    return env.ASSETS.fetch(request);
  },
};
