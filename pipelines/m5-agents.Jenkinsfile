// Module 5: work spread across two nodes.
// Needs the RHEL VM connected as an SSH agent with the label "rhel".
//
// agent none at the top means no executor is held between stages: each
// stage asks for its own node. Files do not travel between nodes on their
// own, so we stash them on one node and unstash them on the other.
pipeline {
    agent none

    options { timestamps() }

    stages {
        stage('Package on the controller') {
            agent { label 'built-in' }
            steps {
                sh '''
                    echo "running on $NODE_NAME in $WORKSPACE"
                    tar czf source.tgz src public db package.json package-lock.json
                '''
                stash name: 'source', includes: 'source.tgz'
            }
        }

        stage('Inspect the RHEL agent') {
            agent { label 'rhel' }
            steps {
                unstash 'source'
                sh '''
                    echo "running on $NODE_NAME in $WORKSPACE"
                    whoami; hostname
                    cat /etc/redhat-release
                    java -version 2>&1 | head -1
                    docker version --format 'docker server {{.Server.Version}}' || echo "no docker access"
                    tar tzf source.tgz | head
                '''
            }
        }

        stage('Same stage on both nodes') {
            matrix {
                axes {
                    axis { name 'NODE_LABEL'; values 'built-in', 'rhel' }
                }
                agent { label "${NODE_LABEL}" }
                stages {
                    stage('Report') {
                        steps { sh 'echo "$NODE_NAME: $(uname -sr), $(nproc) CPUs, $(df -h . | tail -1 | awk \'{print $4}\') free"' }
                    }
                }
            }
        }
    }
}
