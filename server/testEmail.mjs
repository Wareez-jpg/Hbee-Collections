import {loadMailSettings} from './ownerEmail.mjs'

// A sample email now needs an actual order and a running protected dashboard.
if(process.argv.includes('--check')){
  try{
    loadMailSettings()
    console.log('Settings present. No request sent.')
  }catch(error){
    console.error(error.message)
    process.exitCode=1
  }
}else{
  process.argv.push('--orders','--owner-email','--sample')
  await import('../tests/local.mjs')
}
